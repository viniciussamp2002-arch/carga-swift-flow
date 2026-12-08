ALTER TABLE public.comprovantes ADD COLUMN IF NOT EXISTS paginas_extras text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.comprovantes ADD COLUMN IF NOT EXISTS origem_envio text NOT NULL DEFAULT 'motorista';
ALTER TABLE public.comprovantes ADD CONSTRAINT comprovantes_origem_envio_check CHECK (origem_envio IN ('motorista','escritorio'));
UPDATE public.comprovantes SET origem_envio='escritorio' WHERE motorista_id IS NULL OR storage_path LIKE 'escritorio/%';

CREATE OR REPLACE FUNCTION private.office_file_ok(_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT split_part(_path,'/',1)='escritorio' AND split_part(_path,'/',2)=auth.uid()::text
     AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='comprovantes' AND o.name=_path)
$$;

CREATE OR REPLACE FUNCTION public.registrar_documento_escritorio(_id uuid, _tipo text, _paths text[], _obs text DEFAULT '', _nota uuid DEFAULT NULL, _leitura jsonb DEFAULT '{}'::jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); p text; resp text;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF _tipo NOT IN ('devolucao','recusa') THEN RAISE EXCEPTION 'Tipo de documento inválido'; END IF;
  IF _id IS NULL OR coalesce(array_length(_paths,1),0)=0 THEN RAISE EXCEPTION 'Envie ao menos uma fotografia'; END IF;
  IF EXISTS(SELECT 1 FROM comprovantes WHERE id=_id) THEN
    IF EXISTS(SELECT 1 FROM comprovantes WHERE id=_id AND user_id=uid) THEN RETURN _id; END IF;
    RAISE EXCEPTION 'Identificador já utilizado';
  END IF;
  FOREACH p IN ARRAY _paths LOOP
    IF NOT private.office_file_ok(p) THEN RAISE EXCEPTION 'Fotografia não encontrada no armazenamento; envio não concluído'; END IF;
  END LOOP;
  IF _nota IS NOT NULL AND NOT EXISTS(SELECT 1 FROM notas_fiscais WHERE id=_nota) THEN RAISE EXCEPTION 'Nota de origem não encontrada'; END IF;
  SELECT nome INTO resp FROM profiles WHERE id=uid;
  INSERT INTO comprovantes(id,user_id,motorista_id,storage_path,paginas_extras,capturado_em,status,tipo_documento,triagem,observacoes_documento,reconhecimento,origem_envio)
  VALUES(_id,uid,NULL,_paths[1],_paths[2:],now(),'identificado',_tipo,'pendente',coalesce(_obs,''),coalesce(_leitura,'{}'::jsonb)||jsonb_build_object('enviado_por',coalesce(resp,'')),'escritorio');
  IF _nota IS NOT NULL THEN INSERT INTO documento_vinculos(comprovante_id,nota_id) VALUES(_id,_nota); END IF;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
  VALUES('comprovante',_id,'documento_escritorio',concat(CASE _tipo WHEN 'devolucao' THEN 'Nota de devolução' ELSE 'Documento de recusa' END,' enviado pelo portal mobile do escritório; pendente de tratamento; ',array_length(_paths,1),' página(s); por ',coalesce(resp,'usuário')),uid);
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.registrar_documento_escritorio(uuid,text,text[],text,uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.registrar_documento_escritorio(uuid,text,text[],text,uuid,jsonb) TO authenticated, service_role;

CREATE TABLE public.recibos_descarga_cliente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero bigint GENERATED ALWAYS AS IDENTITY,
  cliente text NOT NULL DEFAULT '',
  data_descarga date NOT NULL,
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  situacao text NOT NULL DEFAULT 'nao_cobrado' CHECK (situacao IN ('nao_cobrado','cobrado','recebido')),
  cobrado_em date,
  recebido_em date,
  observacao text NOT NULL DEFAULT '',
  comprovante_path text,
  leitura jsonb NOT NULL DEFAULT '{}'::jsonb,
  cancelado boolean NOT NULL DEFAULT false,
  cancelado_motivo text,
  created_by uuid NOT NULL,
  created_by_nome text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.recibos_descarga_cliente TO authenticated;
GRANT ALL ON public.recibos_descarga_cliente TO service_role;
ALTER TABLE public.recibos_descarga_cliente ENABLE ROW LEVEL SECURITY;
CREATE POLICY recibos_descarga_cliente_read ON public.recibos_descarga_cliente FOR SELECT TO authenticated USING (private.can_finance(auth.uid()));

CREATE TABLE public.recibo_descarga_cliente_notas (
  recibo_id uuid NOT NULL REFERENCES public.recibos_descarga_cliente(id),
  nota_id uuid NOT NULL REFERENCES public.notas_fiscais(id),
  PRIMARY KEY (recibo_id, nota_id)
);
CREATE INDEX recibo_descarga_cliente_notas_nota ON public.recibo_descarga_cliente_notas(nota_id);
GRANT SELECT ON public.recibo_descarga_cliente_notas TO authenticated;
GRANT ALL ON public.recibo_descarga_cliente_notas TO service_role;
ALTER TABLE public.recibo_descarga_cliente_notas ENABLE ROW LEVEL SECURITY;
CREATE POLICY recibo_descarga_cliente_notas_read ON public.recibo_descarga_cliente_notas FOR SELECT TO authenticated USING (private.can_finance(auth.uid()));

CREATE OR REPLACE FUNCTION public.registrar_recibo_descarga_cliente(_id uuid, _dados jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); resp text; v numeric; dt date; sit text:=coalesce(nullif(_dados->>'situacao',''),'nao_cobrado'); path text:=nullif(trim(coalesce(_dados->>'comprovante_path','')),''); ids uuid[]; hoje date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF _id IS NULL THEN RAISE EXCEPTION 'Identificador obrigatório'; END IF;
  IF EXISTS(SELECT 1 FROM recibos_descarga_cliente WHERE id=_id) THEN
    IF EXISTS(SELECT 1 FROM recibos_descarga_cliente WHERE id=_id AND created_by=uid) THEN RETURN _id; END IF;
    RAISE EXCEPTION 'Identificador já utilizado';
  END IF;
  v:=round(nullif(_dados->>'valor','')::numeric,2);
  dt:=nullif(_dados->>'data_descarga','')::date;
  IF v IS NULL OR v<=0 THEN RAISE EXCEPTION 'Informe o valor da descarga'; END IF;
  IF dt IS NULL THEN RAISE EXCEPTION 'Informe a data da descarga'; END IF;
  IF dt>hoje THEN RAISE EXCEPTION 'Data da descarga não pode ser futura'; END IF;
  IF sit NOT IN ('nao_cobrado','cobrado','recebido') THEN RAISE EXCEPTION 'Situação da cobrança inválida'; END IF;
  IF path IS NOT NULL AND NOT private.office_file_ok(path) THEN RAISE EXCEPTION 'Comprovante não encontrado no armazenamento; recibo não registrado'; END IF;
  SELECT coalesce(array_agg(DISTINCT x::uuid),'{}') INTO ids FROM jsonb_array_elements_text(coalesce(_dados->'notas','[]'::jsonb)) x;
  IF (SELECT count(*) FROM notas_fiscais WHERE id=ANY(ids))<>coalesce(array_length(ids,1),0) THEN RAISE EXCEPTION 'Nota fiscal vinculada não encontrada'; END IF;
  SELECT nome INTO resp FROM profiles WHERE id=uid;
  INSERT INTO recibos_descarga_cliente(id,cliente,data_descarga,valor,situacao,cobrado_em,recebido_em,observacao,comprovante_path,leitura,created_by,created_by_nome)
  VALUES(_id,trim(coalesce(_dados->>'cliente','')),dt,v,sit,CASE WHEN sit IN ('cobrado','recebido') THEN hoje END,CASE WHEN sit='recebido' THEN hoje END,trim(coalesce(_dados->>'observacao','')),path,coalesce(_dados->'leitura','{}'::jsonb),uid,coalesce(resp,''));
  INSERT INTO recibo_descarga_cliente_notas(recibo_id,nota_id) SELECT _id, unnest(ids);
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
  VALUES('recibo_descarga_cliente',_id,'criacao',concat('Recibo de descarga no cliente de R$ ',to_char(v,'FM999G999G990D00'),' em ',to_char(dt,'DD/MM/YYYY'),'; ',coalesce(array_length(ids,1),0),' nota(s) vinculada(s); por ',coalesce(resp,'usuário')),uid);
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.registrar_recibo_descarga_cliente(uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.registrar_recibo_descarga_cliente(uuid,jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.atualizar_recibo_descarga_cliente(_id uuid, _situacao text, _data date DEFAULT NULL, _motivo text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); r recibos_descarga_cliente; resp text; dt date:=coalesce(_data,(now() AT TIME ZONE 'America/Fortaleza')::date);
BEGIN
  IF uid IS NULL OR NOT private.can_finance(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO r FROM recibos_descarga_cliente WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recibo não encontrado'; END IF;
  IF r.cancelado THEN RAISE EXCEPTION 'Recibo cancelado'; END IF;
  IF dt>(now() AT TIME ZONE 'America/Fortaleza')::date THEN RAISE EXCEPTION 'Data não pode ser futura'; END IF;
  SELECT nome INTO resp FROM profiles WHERE id=uid;
  IF _situacao='cancelado' THEN
    IF trim(coalesce(_motivo,''))='' THEN RAISE EXCEPTION 'Informe o motivo do cancelamento'; END IF;
    UPDATE recibos_descarga_cliente SET cancelado=true,cancelado_motivo=trim(_motivo),updated_at=now() WHERE id=_id;
  ELSIF _situacao IN ('nao_cobrado','cobrado','recebido') THEN
    IF r.situacao=_situacao THEN RETURN; END IF;
    UPDATE recibos_descarga_cliente SET situacao=_situacao,
      cobrado_em=CASE WHEN _situacao='nao_cobrado' THEN NULL WHEN _situacao='cobrado' THEN dt ELSE coalesce(cobrado_em,dt) END,
      recebido_em=CASE WHEN _situacao='recebido' THEN dt ELSE NULL END, updated_at=now() WHERE id=_id;
  ELSE RAISE EXCEPTION 'Situação inválida'; END IF;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
  VALUES('recibo_descarga_cliente',_id,'situacao',concat('Recibo nº ',r.numero,': ',r.situacao,' → ',_situacao,' em ',to_char(dt,'DD/MM/YYYY'),CASE WHEN trim(coalesce(_motivo,''))<>'' THEN '; '||trim(_motivo) END,'; por ',coalesce(resp,'usuário')),uid);
END $$;
REVOKE EXECUTE ON FUNCTION public.atualizar_recibo_descarga_cliente(uuid,text,date,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.atualizar_recibo_descarga_cliente(uuid,text,date,text) TO authenticated, service_role;