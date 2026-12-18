CREATE TABLE public.recibo_descarga_fotos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_path text NOT NULL UNIQUE,
  observacao text NOT NULL DEFAULT '',
  leitura jsonb NOT NULL DEFAULT '{}'::jsonb,
  recibo_id uuid UNIQUE REFERENCES public.recibos_descarga_cliente(id),
  descartado boolean NOT NULL DEFAULT false,
  descartado_motivo text,
  created_by uuid NOT NULL,
  created_by_nome text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recibo_descarga_fotos_pendentes ON public.recibo_descarga_fotos(created_at) WHERE recibo_id IS NULL AND NOT descartado;
CREATE INDEX recibo_descarga_fotos_autor ON public.recibo_descarga_fotos(created_by);
GRANT SELECT ON public.recibo_descarga_fotos TO authenticated;
GRANT ALL ON public.recibo_descarga_fotos TO service_role;
ALTER TABLE public.recibo_descarga_fotos ENABLE ROW LEVEL SECURITY;
CREATE POLICY recibo_descarga_fotos_read ON public.recibo_descarga_fotos FOR SELECT TO authenticated
  USING (private.can_finance(auth.uid()) OR (created_by = auth.uid() AND private.can_write(auth.uid())));

CREATE OR REPLACE FUNCTION public.enviar_foto_recibo_descarga(_id uuid, _path text, _obs text DEFAULT '', _leitura jsonb DEFAULT '{}'::jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); resp text;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF _id IS NULL THEN RAISE EXCEPTION 'Identificador obrigatório'; END IF;
  IF EXISTS(SELECT 1 FROM recibo_descarga_fotos WHERE id=_id) THEN
    IF EXISTS(SELECT 1 FROM recibo_descarga_fotos WHERE id=_id AND created_by=uid) THEN RETURN _id; END IF;
    RAISE EXCEPTION 'Identificador já utilizado';
  END IF;
  IF NOT private.office_file_ok(_path) THEN RAISE EXCEPTION 'Fotografia não encontrada no armazenamento; envio não concluído'; END IF;
  IF EXISTS(SELECT 1 FROM recibo_descarga_fotos WHERE storage_path=_path) OR EXISTS(SELECT 1 FROM recibos_descarga_cliente WHERE comprovante_path=_path) THEN RAISE EXCEPTION 'Esta fotografia já foi enviada'; END IF;
  SELECT nome INTO resp FROM profiles WHERE id=uid;
  INSERT INTO recibo_descarga_fotos(id,storage_path,observacao,leitura,created_by,created_by_nome)
  VALUES(_id,_path,left(trim(coalesce(_obs,'')),500),coalesce(_leitura,'{}'::jsonb),uid,coalesce(resp,''));
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
  VALUES('recibo_descarga_foto',_id,'envio',concat('Foto de recibo de descarga enviada pelo portal mobile; pendente de atribuição à nota; por ',coalesce(resp,'usuário')),uid);
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.enviar_foto_recibo_descarga(uuid,text,text,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.enviar_foto_recibo_descarga(uuid,text,text,jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.atribuir_foto_recibo_descarga(_foto uuid, _id uuid, _dados jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); f recibo_descarga_fotos; resp text;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO f FROM recibo_descarga_fotos WHERE id=_foto FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Foto não encontrada'; END IF;
  IF f.recibo_id IS NOT NULL THEN
    IF f.recibo_id=_id THEN RETURN _id; END IF;
    RAISE EXCEPTION 'Esta foto já foi atribuída a um recibo';
  END IF;
  IF f.descartado THEN RAISE EXCEPTION 'Esta foto foi descartada'; END IF;
  IF coalesce(jsonb_array_length(coalesce(_dados->'notas','[]'::jsonb)),0)=0 THEN RAISE EXCEPTION 'Informe a nota fiscal do recibo'; END IF;
  IF EXISTS(SELECT 1 FROM recibos_descarga_cliente WHERE id=_id) THEN RAISE EXCEPTION 'Identificador já utilizado'; END IF;
  PERFORM public.registrar_recibo_descarga_cliente(_id, (_dados - 'comprovante_path') || jsonb_build_object('leitura', f.leitura));
  UPDATE recibos_descarga_cliente SET comprovante_path=f.storage_path WHERE id=_id;
  UPDATE recibo_descarga_fotos SET recibo_id=_id, updated_at=now() WHERE id=_foto;
  SELECT nome INTO resp FROM profiles WHERE id=uid;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
  VALUES('recibo_descarga_foto',_foto,'atribuicao',concat('Foto de recibo enviada por ',coalesce(nullif(f.created_by_nome,''),'usuário'),' atribuída a recibo de descarga; por ',coalesce(resp,'usuário')),uid);
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.atribuir_foto_recibo_descarga(uuid,uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.atribuir_foto_recibo_descarga(uuid,uuid,jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.descartar_foto_recibo_descarga(_foto uuid, _motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); f recibo_descarga_fotos; resp text;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF trim(coalesce(_motivo,''))='' THEN RAISE EXCEPTION 'Informe o motivo do descarte'; END IF;
  SELECT * INTO f FROM recibo_descarga_fotos WHERE id=_foto FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Foto não encontrada'; END IF;
  IF f.recibo_id IS NOT NULL THEN RAISE EXCEPTION 'Esta foto já foi atribuída a um recibo'; END IF;
  IF f.descartado THEN RETURN; END IF;
  UPDATE recibo_descarga_fotos SET descartado=true, descartado_motivo=left(trim(_motivo),500), updated_at=now() WHERE id=_foto;
  SELECT nome INTO resp FROM profiles WHERE id=uid;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
  VALUES('recibo_descarga_foto',_foto,'descarte',concat('Foto de recibo descartada: ',trim(_motivo),'; por ',coalesce(resp,'usuário')),uid);
END $$;
REVOKE EXECUTE ON FUNCTION public.descartar_foto_recibo_descarga(uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.descartar_foto_recibo_descarga(uuid,text) TO authenticated, service_role;