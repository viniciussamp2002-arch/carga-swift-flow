-- ===== Fornecedores: área operacional e regra de devolução =====
ALTER TABLE public.fornecedores
  ADD COLUMN IF NOT EXISTS area_operacional text NOT NULL DEFAULT 'deposito' CHECK (area_operacional IN ('deposito','rancheiro')),
  ADD COLUMN IF NOT EXISTS desconta_devolucao_frete boolean NOT NULL DEFAULT false;
UPDATE public.fornecedores SET area_operacional='rancheiro', desconta_devolucao_frete=true
 WHERE regexp_replace(cnpj,'\D','','g') IN (SELECT DISTINCT regexp_replace(coalesce(cnpj_emissor,''),'\D','','g') FROM public.notas_fiscais WHERE origem='rancheiro');

-- ===== Planejamentos =====
CREATE TABLE public.planejamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL,
  identificacao text NOT NULL DEFAULT '',
  observacoes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','convertido','excluido')),
  sequencia jsonb NOT NULL DEFAULT '[]'::jsonb,
  carga_id uuid REFERENCES public.cargas(id),
  composicao jsonb,
  created_by uuid, created_by_nome text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  encerrado_em timestamptz, encerrado_por uuid
);
CREATE UNIQUE INDEX planejamentos_numero_ativo ON public.planejamentos(numero) WHERE status='ativo';
CREATE INDEX planejamentos_status_idx ON public.planejamentos(status);
CREATE INDEX planejamentos_carga_idx ON public.planejamentos(carga_id);
GRANT SELECT, UPDATE ON public.planejamentos TO authenticated;
GRANT ALL ON public.planejamentos TO service_role;
ALTER TABLE public.planejamentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY planejamentos_read ON public.planejamentos FOR SELECT TO authenticated USING (private.can_write(auth.uid()) OR private.can_finance(auth.uid()));
CREATE POLICY planejamentos_update ON public.planejamentos FOR UPDATE TO authenticated USING (private.can_write(auth.uid())) WITH CHECK (private.can_write(auth.uid()));

-- ===== Romaneios =====
CREATE TABLE public.romaneios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fornecedor text NOT NULL DEFAULT 'RANCHEIRO',
  numero text NOT NULL,
  data date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Fortaleza')::date),
  observacoes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'preparacao' CHECK (status IN ('preparacao','faturado','finalizado','cancelado')),
  rascunho jsonb NOT NULL DEFAULT '{}'::jsonb,
  faturado_em timestamptz, faturado_por uuid, faturado_por_nome text,
  finalizado_em timestamptz, finalizado_por uuid, finalizado_por_nome text,
  created_by uuid, created_by_nome text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX romaneios_numero_unico ON public.romaneios(fornecedor, numero) WHERE status<>'cancelado';
CREATE INDEX romaneios_status_idx ON public.romaneios(status);
GRANT SELECT ON public.romaneios TO authenticated;
GRANT ALL ON public.romaneios TO service_role;
ALTER TABLE public.romaneios ENABLE ROW LEVEL SECURITY;
CREATE POLICY romaneios_read ON public.romaneios FOR SELECT TO authenticated USING (private.can_write(auth.uid()) OR private.can_finance(auth.uid()));

ALTER TABLE public.pedidos_fornecedor ADD COLUMN IF NOT EXISTS romaneio_id uuid REFERENCES public.romaneios(id);
CREATE INDEX IF NOT EXISTS pedidos_fornecedor_romaneio_idx ON public.pedidos_fornecedor(romaneio_id);
ALTER TABLE public.notas_fiscais
  ADD COLUMN IF NOT EXISTS planejamento_id uuid REFERENCES public.planejamentos(id),
  ADD COLUMN IF NOT EXISTS romaneio_id uuid REFERENCES public.romaneios(id);
CREATE INDEX IF NOT EXISTS notas_fiscais_planejamento_idx ON public.notas_fiscais(planejamento_id) WHERE planejamento_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS notas_fiscais_romaneio_idx ON public.notas_fiscais(romaneio_id) WHERE romaneio_id IS NOT NULL;

-- Guarda do planejamento: situação e vínculo com a carga só mudam pelas funções
CREATE OR REPLACE FUNCTION public.tg_planejamento_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF coalesce(current_setting('app.planejando', true),'')<>'1' THEN
    IF OLD.status<>'ativo' THEN RAISE EXCEPTION 'Planejamento encerrado: disponível apenas para consulta'; END IF;
    NEW.status:=OLD.status; NEW.carga_id:=OLD.carga_id; NEW.composicao:=OLD.composicao; NEW.encerrado_em:=OLD.encerrado_em; NEW.encerrado_por:=OLD.encerrado_por;
  END IF;
  NEW.numero:=btrim(NEW.numero);
  IF NEW.numero='' THEN RAISE EXCEPTION 'Informe o número do planejamento'; END IF;
  NEW.created_by:=OLD.created_by; NEW.created_by_nome:=OLD.created_by_nome; NEW.created_at:=OLD.created_at;
  NEW.updated_at:=now(); NEW.updated_by:=coalesce(auth.uid(), OLD.updated_by);
  RETURN NEW;
END $$;
CREATE TRIGGER planejamento_guard BEFORE UPDATE ON public.planejamentos FOR EACH ROW EXECUTE FUNCTION public.tg_planejamento_guard();

-- Uma nota reservada em planejamento não entra em carga nem muda de etapa
CREATE OR REPLACE FUNCTION public.tg_nota_planejamento() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE num text; st text;
BEGIN
  IF NEW.planejamento_id IS NULL THEN RETURN NEW; END IF;
  SELECT numero, status INTO num, st FROM planejamentos WHERE id=NEW.planejamento_id;
  IF NEW.carga_id IS NOT NULL OR NEW.status::text<>'disponivel' THEN
    RAISE EXCEPTION 'NF % está reservada no planejamento %: retire-a do planejamento ou envie o planejamento para separação', NEW.numero, num;
  END IF;
  IF (TG_OP='INSERT' OR NEW.planejamento_id IS DISTINCT FROM OLD.planejamento_id) THEN
    IF st IS DISTINCT FROM 'ativo' THEN RAISE EXCEPTION 'Planejamento % não está ativo', num; END IF;
    IF NOT NEW.recebida THEN RAISE EXCEPTION 'NF % aguarda disponibilidade física', NEW.numero; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER nota_planejamento BEFORE INSERT OR UPDATE OF planejamento_id, carga_id, status ON public.notas_fiscais FOR EACH ROW EXECUTE FUNCTION public.tg_nota_planejamento();

CREATE OR REPLACE FUNCTION public.planejar_notas(_planejamento uuid, _novo jsonb, _notas uuid[], _fracionar boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); pid uuid:=_planejamento; p planejamentos; n record; num text; _nome text; rom text; pl text; src record;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  _notas:=coalesce(_notas,'{}'::uuid[]);
  PERFORM set_config('app.planejando','1',true);
  IF pid IS NULL THEN
    num:=btrim(coalesce(_novo->>'numero',''));
    IF num='' THEN RAISE EXCEPTION 'Informe o número do planejamento'; END IF;
    IF EXISTS(SELECT 1 FROM planejamentos WHERE status='ativo' AND numero=num) THEN RAISE EXCEPTION 'Já existe um planejamento ativo com o número %', num; END IF;
    SELECT coalesce(nullif(pr.nome,''),pr.email) INTO _nome FROM profiles pr WHERE pr.id=uid;
    INSERT INTO planejamentos(numero,identificacao,observacoes,created_by,created_by_nome,updated_by)
      VALUES(num,btrim(coalesce(_novo->>'identificacao','')),btrim(coalesce(_novo->>'observacoes','')),uid,_nome,uid) RETURNING id INTO pid;
    INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('planejamento',pid,'criacao','Planejamento '||num||' criado',uid);
  END IF;
  SELECT * INTO p FROM planejamentos WHERE id=pid FOR UPDATE;
  IF NOT FOUND OR p.status<>'ativo' THEN RAISE EXCEPTION 'Planejamento não está ativo'; END IF;
  FOR n IN SELECT id, numero, status::text st, carga_id, recebida FROM notas_fiscais WHERE id=ANY(_notas) ORDER BY id FOR UPDATE LOOP
    IF n.carga_id IS NOT NULL OR n.st<>'disponivel' THEN RAISE EXCEPTION 'NF % não está disponível (já está em carga ou foi movimentada)', n.numero; END IF;
    IF NOT n.recebida THEN RAISE EXCEPTION 'NF % aguarda disponibilidade física', n.numero; END IF;
  END LOOP;
  IF NOT coalesce(_fracionar,false) THEN
    SELECT r.numero, o.numero INTO rom, pl FROM notas_fiscais x JOIN romaneios r ON r.id=x.romaneio_id JOIN planejamentos o ON o.id=x.planejamento_id
     WHERE x.id=ANY(_notas) AND x.planejamento_id<>pid
       AND EXISTS(SELECT 1 FROM notas_fiscais y WHERE y.romaneio_id=x.romaneio_id AND y.planejamento_id=x.planejamento_id AND y.id<>ALL(_notas)) LIMIT 1;
    IF rom IS NOT NULL THEN RAISE EXCEPTION 'ROMANEIO_DIVIDIDO: o romaneio % ficaria dividido entre o planejamento % e o planejamento %. Mova o romaneio inteiro ou confirme o fracionamento.', rom, pl, p.numero; END IF;
  END IF;
  FOR src IN SELECT x.planejamento_id sid, o.numero snum, count(*) c FROM notas_fiscais x LEFT JOIN planejamentos o ON o.id=x.planejamento_id
     WHERE x.id=ANY(_notas) AND x.planejamento_id IS DISTINCT FROM pid GROUP BY 1,2 LOOP
    INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('planejamento',pid,'notas',
      CASE WHEN src.sid IS NULL THEN format('%s nota(s) adicionada(s) ao planejamento %s', src.c, p.numero) ELSE format('%s nota(s) recebida(s) do planejamento %s', src.c, src.snum) END, uid);
    IF src.sid IS NOT NULL THEN
      INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('planejamento',src.sid,'notas',format('%s nota(s) transferida(s) para o planejamento %s', src.c, p.numero),uid);
      UPDATE planejamentos SET updated_at=now() WHERE id=src.sid;
    END IF;
  END LOOP;
  UPDATE notas_fiscais SET planejamento_id=pid WHERE id=ANY(_notas) AND planejamento_id IS DISTINCT FROM pid;
  UPDATE planejamentos SET updated_at=now() WHERE id=pid;
  RETURN pid;
END $$;

CREATE OR REPLACE FUNCTION public.planejamento_remover_notas(_notas uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); c int; src record;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  PERFORM set_config('app.planejando','1',true);
  FOR src IN SELECT x.planejamento_id sid, count(*) c FROM notas_fiscais x WHERE x.id=ANY(_notas) AND x.planejamento_id IS NOT NULL GROUP BY 1 LOOP
    INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('planejamento',src.sid,'notas',format('%s nota(s) retirada(s) do planejamento', src.c),uid);
    UPDATE planejamentos SET updated_at=now() WHERE id=src.sid;
  END LOOP;
  UPDATE notas_fiscais SET planejamento_id=NULL WHERE id=ANY(_notas) AND planejamento_id IS NOT NULL;
  GET DIAGNOSTICS c = ROW_COUNT;
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION private.planejamento_snapshot(_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',n.id,'numero',n.numero,'cliente',n.cliente,'cnpj_destinatario',n.cnpj_destinatario,'fornecedor',n.fornecedor,'cidade',n.cidade,'uf',n.uf,'peso',n.peso,'volumes',n.volumes,'romaneio_id',n.romaneio_id) ORDER BY n.cidade,n.cliente,n.numero),'[]'::jsonb)
  FROM notas_fiscais n WHERE n.planejamento_id=_id
$$;

CREATE OR REPLACE FUNCTION public.planejamento_excluir(_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); p planejamentos; c int;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  PERFORM set_config('app.planejando','1',true);
  SELECT * INTO p FROM planejamentos WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR p.status<>'ativo' THEN RAISE EXCEPTION 'Planejamento não está ativo'; END IF;
  UPDATE planejamentos SET status='excluido', composicao=jsonb_build_object('motivo','excluido','notas',private.planejamento_snapshot(_id)), encerrado_em=now(), encerrado_por=uid WHERE id=_id;
  UPDATE notas_fiscais SET planejamento_id=NULL WHERE planejamento_id=_id;
  GET DIAGNOSTICS c = ROW_COUNT;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('planejamento',_id,'exclusao',format('Planejamento %s excluído; %s nota(s) liberada(s)', p.numero, c),uid);
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION public.planejamento_juntar(_origem uuid, _destino uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); o planejamentos; d planejamentos; c int;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF _origem=_destino THEN RAISE EXCEPTION 'Escolha planejamentos diferentes'; END IF;
  PERFORM set_config('app.planejando','1',true);
  SELECT * INTO o FROM planejamentos WHERE id=_origem FOR UPDATE;
  SELECT * INTO d FROM planejamentos WHERE id=_destino FOR UPDATE;
  IF o.status IS DISTINCT FROM 'ativo' OR d.status IS DISTINCT FROM 'ativo' THEN RAISE EXCEPTION 'Planejamento não está ativo'; END IF;
  UPDATE planejamentos SET status='excluido', composicao=jsonb_build_object('motivo','juntado','destino',d.numero,'destino_id',d.id,'notas',private.planejamento_snapshot(_origem)), encerrado_em=now(), encerrado_por=uid WHERE id=_origem;
  UPDATE notas_fiscais SET planejamento_id=_destino WHERE planejamento_id=_origem;
  GET DIAGNOSTICS c = ROW_COUNT;
  UPDATE planejamentos SET updated_at=now(), sequencia=d.sequencia || coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(o.sequencia) e WHERE NOT d.sequencia @> jsonb_build_array(e)),'[]'::jsonb) WHERE id=_destino;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES
    ('planejamento',_origem,'juncao',format('Planejamento %s juntado ao planejamento %s (%s nota(s))', o.numero, d.numero, c),uid),
    ('planejamento',_destino,'juncao',format('Recebeu %s nota(s) do planejamento %s', c, o.numero),uid);
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION public.planejamento_enviar_separacao(_id uuid, _motorista uuid, _veiculo uuid, _data date, _obs text, _layout jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); p planejamentos; n record; cid uuid; cnum int; c int; snap jsonb;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  PERFORM set_config('app.planejando','1',true);
  SELECT * INTO p FROM planejamentos WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR p.status<>'ativo' THEN RAISE EXCEPTION 'Planejamento não está ativo ou já foi enviado para separação'; END IF;
  c:=0;
  FOR n IN SELECT id, numero, status::text st, carga_id, recebida FROM notas_fiscais WHERE planejamento_id=_id ORDER BY id FOR UPDATE LOOP
    c:=c+1;
    IF n.carga_id IS NOT NULL OR n.st<>'disponivel' OR NOT n.recebida THEN RAISE EXCEPTION 'NF % não está mais disponível para montagem', n.numero; END IF;
  END LOOP;
  IF c=0 THEN RAISE EXCEPTION 'Planejamento sem notas'; END IF;
  snap:=private.planejamento_snapshot(_id);
  INSERT INTO cargas(motorista_id,veiculo_id,data_prevista_saida,observacoes,status,created_by,mapa_modo,mapa_layout)
    VALUES(_motorista,_veiculo,_data,nullif(btrim(concat_ws(' — ', nullif(btrim(coalesce(_obs,'')),''), 'Planejamento '||p.numero||CASE WHEN p.identificacao<>'' THEN ' ('||p.identificacao||')' ELSE '' END)),''),'separacao',uid,
      CASE WHEN jsonb_typeof(_layout)='array' AND jsonb_array_length(_layout)>0 THEN 'personalizado' ELSE 'individual' END,
      CASE WHEN jsonb_typeof(_layout)='array' THEN _layout ELSE '[]'::jsonb END)
    RETURNING id, numero INTO cid, cnum;
  UPDATE notas_fiscais SET carga_id=cid, status='separacao', planejamento_id=NULL WHERE planejamento_id=_id;
  UPDATE planejamentos SET status='convertido', carga_id=cid, composicao=jsonb_build_object('motivo','separacao','carga',cnum,'notas',snap), encerrado_em=now(), encerrado_por=uid WHERE id=_id;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
    SELECT 'nota',(x->>'id')::uuid,'vinculo_carga',format('Nota vinculada à carga #%s (planejamento %s)', cnum, p.numero),uid FROM jsonb_array_elements(snap) x;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES
    ('carga',cid,'criada',format('Carga #%s criada a partir do planejamento %s com %s nota(s)', cnum, p.numero, c),uid),
    ('planejamento',_id,'separacao',format('Planejamento %s enviado para separação: carga #%s', p.numero, cnum),uid);
  RETURN jsonb_build_object('carga_id',cid,'numero',cnum,'notas',c);
END $$;

-- ===== Romaneios: funções =====
CREATE OR REPLACE FUNCTION public.romaneio_salvar(_id uuid, _dados jsonb, _pedidos uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); rid uuid:=_id; r romaneios; num text:=btrim(coalesce(_dados->>'numero','')); _nome text; dt date:=coalesce(nullif(_dados->>'data','')::date,(now() AT TIME ZONE 'America/Fortaleza')::date);
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF num='' THEN RAISE EXCEPTION 'Informe o número do romaneio'; END IF;
  IF EXISTS(SELECT 1 FROM romaneios WHERE fornecedor='RANCHEIRO' AND numero=num AND status<>'cancelado' AND id IS DISTINCT FROM rid) THEN RAISE EXCEPTION 'Já existe o romaneio %', num; END IF;
  IF rid IS NULL THEN
    SELECT coalesce(nullif(pr.nome,''),pr.email) INTO _nome FROM profiles pr WHERE pr.id=uid;
    INSERT INTO romaneios(numero,data,observacoes,rascunho,created_by,created_by_nome)
      VALUES(num,dt,btrim(coalesce(_dados->>'observacoes','')),coalesce(_dados->'rascunho','{}'::jsonb),uid,_nome) RETURNING id INTO rid;
    INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('romaneio',rid,'criacao','Romaneio '||num||' criado (em preparação)',uid);
  ELSE
    SELECT * INTO r FROM romaneios WHERE id=rid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Romaneio não encontrado'; END IF;
    IF r.status<>'preparacao' THEN RAISE EXCEPTION 'Romaneio já faturado: composição bloqueada'; END IF;
    UPDATE romaneios SET numero=num, data=dt, observacoes=btrim(coalesce(_dados->>'observacoes','')), rascunho=coalesce(_dados->'rascunho',rascunho), updated_at=now() WHERE id=rid;
  END IF;
  IF _pedidos IS NOT NULL THEN
    IF EXISTS(SELECT 1 FROM pedidos_fornecedor WHERE id=ANY(_pedidos) AND (status='cancelado' OR fornecedor<>'RANCHEIRO' OR (romaneio_id IS NOT NULL AND romaneio_id<>rid))) THEN
      RAISE EXCEPTION 'Há pedido cancelado ou já vinculado a outro romaneio na seleção'; END IF;
    UPDATE pedidos_fornecedor SET romaneio_id=NULL WHERE romaneio_id=rid AND id<>ALL(_pedidos);
    UPDATE pedidos_fornecedor SET romaneio_id=rid WHERE id=ANY(_pedidos) AND romaneio_id IS DISTINCT FROM rid;
  END IF;
  RETURN rid;
END $$;

CREATE OR REPLACE FUNCTION public.romaneio_cancelar(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); r romaneios;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO r FROM romaneios WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR r.status<>'preparacao' THEN RAISE EXCEPTION 'Somente romaneios em preparação podem ser cancelados'; END IF;
  UPDATE pedidos_fornecedor SET romaneio_id=NULL WHERE romaneio_id=_id;
  UPDATE romaneios SET status='cancelado', rascunho='{}'::jsonb, updated_at=now() WHERE id=_id;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('romaneio',_id,'cancelamento','Romaneio '||r.numero||' cancelado antes do faturamento; pedidos liberados',uid);
END $$;

CREATE OR REPLACE FUNCTION public.romaneio_confirmar_faturamento(_id uuid, _disponivel boolean, _data_fisica date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); r romaneios; notas jsonb; vinc jsonb; completos uuid[]; res jsonb:='{}'::jsonb; c int; soltos int; total int; _nome text; outro text;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO r FROM romaneios WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR r.status<>'preparacao' THEN RAISE EXCEPTION 'Romaneio não está em preparação'; END IF;
  notas:=coalesce(r.rascunho->'notas','[]'::jsonb); vinc:=coalesce(r.rascunho->'vinculos','[]'::jsonb);
  completos:=ARRAY(SELECT (e#>>'{}')::uuid FROM jsonb_array_elements(coalesce(r.rascunho->'completos','[]'::jsonb)) e);
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(vinc) v WHERE NOT EXISTS(SELECT 1 FROM pedidos_fornecedor p WHERE p.id=(v->>'pedido')::uuid AND p.romaneio_id=_id)) THEN
    RAISE EXCEPTION 'Há nota vinculada a pedido que não pertence a este romaneio'; END IF;
  IF jsonb_array_length(vinc)>0 THEN
    res:=public.faturar_pedidos(notas, vinc, completos, _disponivel, _data_fisica);
  END IF;
  SELECT x.numero INTO outro FROM notas_fiscais n JOIN pedido_notas pn ON pn.nota_id=n.id JOIN pedidos_fornecedor p ON p.id=pn.pedido_id JOIN romaneios x ON x.id=n.romaneio_id
   WHERE p.romaneio_id=_id AND n.romaneio_id<>_id LIMIT 1;
  IF outro IS NOT NULL THEN RAISE EXCEPTION 'Há nota fiscal que já pertence ao romaneio %', outro; END IF;
  UPDATE notas_fiscais n SET romaneio_id=_id WHERE n.romaneio_id IS NULL
    AND EXISTS(SELECT 1 FROM pedido_notas pn JOIN pedidos_fornecedor p ON p.id=pn.pedido_id WHERE pn.nota_id=n.id AND p.romaneio_id=_id);
  SELECT count(*) INTO total FROM notas_fiscais WHERE romaneio_id=_id;
  IF total=0 THEN RAISE EXCEPTION 'Importe ao menos um XML e vincule-o a um pedido antes de confirmar o faturamento'; END IF;
  UPDATE pedidos_fornecedor p SET romaneio_id=NULL WHERE p.romaneio_id=_id AND NOT EXISTS(SELECT 1 FROM pedido_notas pn WHERE pn.pedido_id=p.id);
  GET DIAGNOSTICS soltos = ROW_COUNT;
  SELECT coalesce(nullif(pr.nome,''),pr.email) INTO _nome FROM profiles pr WHERE pr.id=uid;
  UPDATE romaneios SET status='faturado', rascunho='{}'::jsonb, faturado_em=now(), faturado_por=uid, faturado_por_nome=_nome, updated_at=now() WHERE id=_id;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('romaneio',_id,'faturamento',
    format('Faturamento do romaneio %s confirmado: %s nota(s)%s', r.numero, total, CASE WHEN soltos>0 THEN format('; %s pedido(s) sem nota voltaram para Pedidos', soltos) ELSE '' END),uid);
  RETURN res || jsonb_build_object('notas',total,'pedidos_sem_nota',soltos);
END $$;

CREATE OR REPLACE FUNCTION public.romaneio_finalizar(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); r romaneios; pend int; _nome text;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO r FROM romaneios WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR r.status<>'faturado' THEN RAISE EXCEPTION 'Somente romaneios faturados podem ser finalizados'; END IF;
  SELECT count(*) INTO pend FROM notas_fiscais WHERE romaneio_id=_id AND status::text NOT IN ('entregue','devolvida');
  IF pend>0 THEN RAISE EXCEPTION '% nota(s) do romaneio ainda sem entrega confirmada', pend; END IF;
  SELECT count(*) INTO pend FROM devolucoes d JOIN notas_fiscais n ON n.id=d.nota_origem_id WHERE n.romaneio_id=_id AND (d.peso_devolvido IS NULL OR d.documental='pendente');
  IF pend>0 THEN RAISE EXCEPTION '% devolução(ões) do romaneio pendente(s) de conferência ou de peso', pend; END IF;
  SELECT coalesce(nullif(pr.nome,''),pr.email) INTO _nome FROM profiles pr WHERE pr.id=uid;
  UPDATE romaneios SET status='finalizado', finalizado_em=now(), finalizado_por=uid, finalizado_por_nome=_nome, updated_at=now() WHERE id=_id;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('romaneio',_id,'finalizacao','Romaneio '||r.numero||' finalizado operacionalmente',uid);
END $$;

-- ===== Documentos de transporte compartilhados =====
CREATE TABLE public.documentos_transporte (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('cte','nfse')),
  numero text NOT NULL CHECK (length(btrim(numero))>0),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  UNIQUE (tipo, numero)
);
GRANT SELECT ON public.documentos_transporte TO authenticated;
GRANT ALL ON public.documentos_transporte TO service_role;
ALTER TABLE public.documentos_transporte ENABLE ROW LEVEL SECURITY;
CREATE POLICY documentos_transporte_read ON public.documentos_transporte FOR SELECT TO authenticated USING (private.can_write(auth.uid()) OR private.can_finance(auth.uid()));

ALTER TABLE public.documentos_cobranca_nota ADD COLUMN IF NOT EXISTS documento_id uuid REFERENCES public.documentos_transporte(id);
CREATE INDEX IF NOT EXISTS documentos_cobranca_nota_documento_idx ON public.documentos_cobranca_nota(documento_id);

ALTER TABLE public.documentos_cobranca_nota DISABLE TRIGGER doc_cobranca_audit;
INSERT INTO public.documentos_transporte(tipo, numero) SELECT DISTINCT tipo, btrim(numero) FROM public.documentos_cobranca_nota ON CONFLICT DO NOTHING;
UPDATE public.documentos_cobranca_nota d SET documento_id=t.id FROM public.documentos_transporte t WHERE t.tipo=d.tipo AND t.numero=btrim(d.numero) AND d.documento_id IS NULL;
ALTER TABLE public.documentos_cobranca_nota ENABLE TRIGGER doc_cobranca_audit;

CREATE OR REPLACE FUNCTION public.tg_doc_cobranca() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE did uuid;
BEGIN
  NEW.numero := btrim(NEW.numero); NEW.atualizado_por := auth.uid(); NEW.atualizado_em := now();
  SELECT id INTO did FROM documentos_transporte WHERE tipo=NEW.tipo AND numero=NEW.numero;
  IF did IS NULL THEN
    INSERT INTO documentos_transporte(tipo,numero,created_by,updated_by) VALUES(NEW.tipo,NEW.numero,auth.uid(),auth.uid())
      ON CONFLICT (tipo,numero) DO UPDATE SET updated_at=now() RETURNING id INTO did;
  END IF;
  NEW.documento_id := did;
  IF TG_OP='INSERT' OR OLD.tipo<>NEW.tipo OR OLD.numero<>NEW.numero THEN
    INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('nota',NEW.nota_id,'documento_cobranca',
      format('Documento de cobrança %s nº %s%s', upper(NEW.tipo), NEW.numero, CASE WHEN TG_OP='UPDATE' THEN format(' (antes: %s nº %s)', upper(OLD.tipo), OLD.numero) ELSE '' END), auth.uid());
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.vincular_documento_transporte(_notas uuid[], _tipo text, _numero text, _substituir boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); num text:=btrim(coalesce(_numero,'')); n record; c int;
BEGIN
  IF NOT (private.can_write(uid) OR private.can_finance(uid)) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF _tipo NOT IN ('cte','nfse') THEN RAISE EXCEPTION 'Tipo de documento inválido'; END IF;
  IF num='' THEN RAISE EXCEPTION 'Informe o número do documento'; END IF;
  IF coalesce(cardinality(_notas),0)=0 THEN RAISE EXCEPTION 'Selecione as notas'; END IF;
  FOR n IN SELECT nf.numero, dc.tipo, dc.numero doc FROM notas_fiscais nf JOIN documentos_cobranca_nota dc ON dc.nota_id=nf.id WHERE nf.id=ANY(_notas) LOOP
    IF (n.tipo<>_tipo OR n.doc<>num) AND NOT coalesce(_substituir,false) THEN RAISE EXCEPTION 'NF % já está vinculada ao % nº %', n.numero, upper(n.tipo), n.doc; END IF;
  END LOOP;
  INSERT INTO documentos_cobranca_nota(nota_id,tipo,numero) SELECT nf.id,_tipo,num FROM notas_fiscais nf WHERE nf.id=ANY(_notas)
    ON CONFLICT (nota_id) DO UPDATE SET tipo=excluded.tipo, numero=excluded.numero
    WHERE documentos_cobranca_nota.tipo<>excluded.tipo OR documentos_cobranca_nota.numero<>excluded.numero;
  GET DIAGNOSTICS c = ROW_COUNT;
  DELETE FROM documentos_transporte t WHERE NOT EXISTS(SELECT 1 FROM documentos_cobranca_nota x WHERE x.documento_id=t.id);
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION public.corrigir_documento_transporte(_documento uuid, _tipo text, _numero text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); num text:=btrim(coalesce(_numero,'')); d documentos_transporte; c int;
BEGIN
  IF NOT (private.can_write(uid) OR private.can_finance(uid)) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF _tipo NOT IN ('cte','nfse') THEN RAISE EXCEPTION 'Tipo de documento inválido'; END IF;
  IF num='' THEN RAISE EXCEPTION 'Informe o número do documento'; END IF;
  SELECT * INTO d FROM documentos_transporte WHERE id=_documento FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Documento não encontrado'; END IF;
  IF d.tipo=_tipo AND d.numero=num THEN RETURN 0; END IF;
  IF NOT EXISTS(SELECT 1 FROM documentos_transporte WHERE tipo=_tipo AND numero=num) THEN
    UPDATE documentos_transporte SET tipo=_tipo, numero=num, updated_at=now(), updated_by=uid WHERE id=_documento;
  END IF;
  UPDATE documentos_cobranca_nota SET tipo=_tipo, numero=num WHERE documento_id=_documento;
  GET DIAGNOSTICS c = ROW_COUNT;
  DELETE FROM documentos_transporte t WHERE NOT EXISTS(SELECT 1 FROM documentos_cobranca_nota x WHERE x.documento_id=t.id);
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION public.desvincular_documento_transporte(_nota uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); d documentos_cobranca_nota;
BEGIN
  IF NOT (private.can_write(uid) OR private.can_finance(uid)) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF EXISTS(SELECT 1 FROM cobranca_itens ci WHERE ci.nota_id=_nota AND ci.ativo) THEN RAISE EXCEPTION 'Nota já enviada para cobrança: o documento não pode ser desvinculado'; END IF;
  DELETE FROM documentos_cobranca_nota WHERE nota_id=_nota RETURNING * INTO d;
  IF d.nota_id IS NULL THEN RETURN; END IF;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('nota',_nota,'documento_cobranca',format('Vínculo com %s nº %s removido', upper(d.tipo), d.numero),uid);
  DELETE FROM documentos_transporte t WHERE NOT EXISTS(SELECT 1 FROM documentos_cobranca_nota x WHERE x.documento_id=t.id);
END $$;

-- ===== Devoluções: peso devolvido e ajuste de frete =====
ALTER TABLE public.devolucoes
  ADD COLUMN IF NOT EXISTS peso_devolvido numeric CHECK (peso_devolvido IS NULL OR peso_devolvido>=0),
  ADD COLUMN IF NOT EXISTS peso_origem text CHECK (peso_origem IS NULL OR peso_origem IN ('xml','manual')),
  ADD COLUMN IF NOT EXISTS peso_registrado_por uuid,
  ADD COLUMN IF NOT EXISTS peso_registrado_em timestamptz;
CREATE INDEX IF NOT EXISTS devolucoes_nota_origem_idx ON public.devolucoes(nota_origem_id);

CREATE OR REPLACE FUNCTION private.prepare_freight(_nota uuid, _motivo text DEFAULT ''::text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n notas_fiscais; f uuid; t tabelas_frete; km numeric; mem jsonb; mem0 jsonb; calc uuid; st text; regras jsonb; candidates int; city text; destination_uf text; peso numeric; peso_bruto numeric; dev numeric:=0; desconta boolean; billed boolean;
BEGIN
  SELECT * INTO n FROM notas_fiscais WHERE id=_nota FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nota não encontrada'; END IF;
  IF EXISTS(SELECT 1 FROM financeiro WHERE nota_fiscal_id=_nota AND estado_frete IN ('conferido','pronto_faturamento','faturado')) THEN RAISE EXCEPTION 'Frete fechado: recálculo bloqueado'; END IF;
  SELECT id, desconta_devolucao_frete INTO f, desconta FROM fornecedores WHERE cnpj=regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g');
  city:=coalesce(nullif(n.destino_entrega_cidade,''),n.cidade); destination_uf:=coalesce(nullif(n.destino_entrega_uf,''),n.uf);
  peso_bruto:=coalesce(n.peso_frete,n.peso); peso:=peso_bruto;
  IF coalesce(desconta,false) THEN
    SELECT coalesce(sum(peso_devolvido),0) INTO dev FROM devolucoes WHERE nota_origem_id=_nota AND peso_devolvido IS NOT NULL;
    peso:=greatest(peso_bruto-dev,0);
  END IF;
  IF n.tabela_frete_id IS NOT NULL THEN
    SELECT * INTO t FROM tabelas_frete WHERE id=n.tabela_frete_id AND fornecedor_id=f AND ativo AND inicio<=coalesce(n.data_emissao,current_date) AND (fim IS NULL OR fim>=coalesce(n.data_emissao,current_date));
  ELSE
    SELECT count(*) INTO candidates FROM (SELECT DISTINCT ON (nome) * FROM tabelas_frete WHERE fornecedor_id=f AND inicio<=coalesce(n.data_emissao,current_date) AND (fim IS NULL OR fim>=coalesce(n.data_emissao,current_date)) ORDER BY nome,versao DESC,created_at DESC) x WHERE ativo;
    IF candidates=1 THEN
      SELECT x.* INTO t FROM (SELECT DISTINCT ON (nome) * FROM tabelas_frete WHERE fornecedor_id=f AND inicio<=coalesce(n.data_emissao,current_date) AND (fim IS NULL OR fim>=coalesce(n.data_emissao,current_date)) ORDER BY nome,versao DESC,created_at DESC) x WHERE ativo LIMIT 1;
    END IF;
  END IF;
  SELECT d.km INTO km FROM distancias d WHERE lower(trim(d.cidade))=lower(trim(city)) AND upper(d.uf)=upper(destination_uf) ORDER BY atualizado_em DESC LIMIT 1;
  IF t.id IS NULL THEN
    st:=CASE WHEN candidates>1 THEN 'calculo_pendente' ELSE 'sem_tabela' END;
    mem:=jsonb_build_object('situacao',st,'total',NULL,'erro',CASE WHEN candidates>1 THEN 'Selecione o contrato aplicável' ELSE 'Sem tabela ativa aplicável' END);
  ELSE
    regras:=private.freight_city_rules(t.regras,city,destination_uf);
    mem:=public.simular_frete(regras,peso,n.valor,km); st:=mem->>'situacao';
    IF dev>0 THEN
      mem0:=public.simular_frete(regras,peso_bruto,n.valor,km);
      mem:=mem||jsonb_build_object('total_original',(mem0->>'total')::numeric,'ajuste_devolucao',(mem->>'total')::numeric-(mem0->>'total')::numeric);
    END IF;
  END IF;
  IF dev>0 THEN mem:=mem||jsonb_build_object('peso_original',peso_bruto,'peso_devolvido',dev,'peso_liquido',peso); END IF;
  mem:=mem||jsonb_build_object('peso',peso,'valor_nf',n.valor,'origem','Teresina / PI','destino',city||' / '||coalesce(destination_uf,''),'fornecedor',n.fornecedor,'tabela',t.nome,'versao',t.versao,'data_referencia',coalesce(n.data_emissao,current_date),'distancia',km,'regras_aplicadas',regras);
  INSERT INTO calculos_frete(nota_id,tabela_id,situacao,total,memoria,motivo) VALUES(_nota,t.id,st,(mem->>'total')::numeric,mem,_motivo) RETURNING id INTO calc;
  billed:=EXISTS(SELECT 1 FROM comprovantes WHERE nota_id=_nota AND status='aprovado' AND tipo_documento='canhoto');
  INSERT INTO financeiro(nota_fiscal_id,fornecedor_id,previsao,estado_frete) VALUES(_nota,f,NOT billed,st) ON CONFLICT(nota_fiscal_id) DO NOTHING;
  UPDATE financeiro SET fornecedor_id=f,previsao=NOT billed,calculo_id=calc,estado_frete=CASE WHEN st='pre_calculado' AND billed THEN 'aguardando_conferencia' ELSE st END,valor_base=coalesce((mem->>'base')::numeric,0),valor_ad_valorem=coalesce((mem->>'ad_valorem')::numeric,0),valor_tributos=coalesce((mem->>'tributos')::numeric,0),valor_taxa_extra=coalesce((mem->>'adicionais')::numeric,0),valor_frete=coalesce((mem->>'total')::numeric,0),distancia=km WHERE nota_fiscal_id=_nota;
  RETURN calc;
END $$;

CREATE OR REPLACE FUNCTION public.registrar_peso_devolucao(_devolucao uuid, _peso numeric, _origem text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); d devolucoes; n notas_fiscais; outros numeric; desconta boolean; fechado boolean:=false; recalculado boolean:=false; limite numeric;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO d FROM devolucoes WHERE id=_devolucao FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devolução não encontrada'; END IF;
  IF d.nota_origem_id IS NULL THEN RAISE EXCEPTION 'Vincule a nota fiscal de origem antes de informar o peso devolvido'; END IF;
  SELECT * INTO n FROM notas_fiscais WHERE id=d.nota_origem_id FOR UPDATE;
  IF _peso IS NOT NULL THEN
    IF _peso<0 THEN RAISE EXCEPTION 'Peso devolvido inválido'; END IF;
    IF coalesce(_origem,'') NOT IN ('xml','manual') THEN RAISE EXCEPTION 'Informe a origem do peso (XML ou manual)'; END IF;
    limite:=coalesce(n.peso_frete,n.peso);
    SELECT coalesce(sum(peso_devolvido),0) INTO outros FROM devolucoes WHERE nota_origem_id=d.nota_origem_id AND id<>d.id AND peso_devolvido IS NOT NULL;
    IF outros+_peso>limite THEN RAISE EXCEPTION 'Peso devolvido (% kg, somando outras devoluções) é superior ao peso da NF % (% kg)', outros+_peso, n.numero, limite; END IF;
  END IF;
  UPDATE devolucoes SET peso_devolvido=_peso, peso_origem=CASE WHEN _peso IS NULL THEN NULL ELSE _origem END, peso_registrado_por=uid, peso_registrado_em=now(), updated_at=now() WHERE id=_devolucao;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES
    ('devolucao',d.id,'peso',CASE WHEN _peso IS NULL THEN 'Peso devolvido removido' ELSE format('Peso devolvido: %s kg (origem: %s)', _peso, _origem) END,uid),
    ('nota',n.id,'devolucao_peso',CASE WHEN _peso IS NULL THEN format('Peso da devolução D%s removido', d.controle) ELSE format('Devolução D%s: %s kg devolvidos (origem: %s)', d.controle, _peso, _origem) END,uid);
  SELECT desconta_devolucao_frete INTO desconta FROM fornecedores WHERE cnpj=regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g');
  IF coalesce(desconta,false) THEN
    IF EXISTS(SELECT 1 FROM financeiro WHERE nota_fiscal_id=n.id AND estado_frete IN ('conferido','pronto_faturamento','faturado')) OR EXISTS(SELECT 1 FROM cobranca_itens ci WHERE ci.nota_id=n.id AND ci.ativo) THEN
      fechado:=true;
    ELSE
      BEGIN
        PERFORM private.prepare_freight(n.id, format('Ajuste por devolução D%s', d.controle)); recalculado:=true;
      EXCEPTION WHEN OTHERS THEN fechado:=true; END;
    END IF;
  END IF;
  RETURN jsonb_build_object('recalculado',recalculado,'cobranca_fechada',fechado,'desconta',coalesce(desconta,false));
END $$;

CREATE OR REPLACE FUNCTION public.tg_cobranca_devolucao_pendente() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE num text;
BEGIN
  SELECT n.numero INTO num FROM devolucoes d JOIN notas_fiscais n ON n.id=d.nota_origem_id
    JOIN fornecedores f ON f.cnpj=regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g')
   WHERE d.nota_origem_id=NEW.nota_id AND f.desconta_devolucao_frete AND (d.peso_devolvido IS NULL OR d.documental='pendente') LIMIT 1;
  IF num IS NOT NULL THEN RAISE EXCEPTION 'NF % possui devolução pendente de conferência: informe o peso devolvido antes de enviar a cobrança', num; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cobranca_devolucao_pendente BEFORE INSERT ON public.cobranca_itens FOR EACH ROW EXECUTE FUNCTION public.tg_cobranca_devolucao_pendente();