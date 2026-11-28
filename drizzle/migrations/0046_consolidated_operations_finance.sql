
-- A. Clientes
ALTER TABLE public.clientes_agendamento ADD COLUMN IF NOT EXISTS necessita_agendamento boolean NOT NULL DEFAULT true;
UPDATE public.clientes_agendamento SET necessita_agendamento = ativo;
UPDATE public.clientes_agendamento SET ativo = true WHERE NOT ativo;
COMMENT ON COLUMN public.clientes_agendamento.ativo IS 'Cadastro ativo; agendamento é controlado por necessita_agendamento';

CREATE OR REPLACE FUNCTION public.tg_nota_agendamento()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.recebida AND NEW.cnpj_destinatario IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.clientes_agendamento c
    WHERE c.ativo AND c.necessita_agendamento AND regexp_replace(c.cnpj,'\D','','g') = regexp_replace(NEW.cnpj_destinatario,'\D','','g')
  ) THEN
    INSERT INTO public.agendamentos(nota_id) VALUES (NEW.id) ON CONFLICT (nota_id) DO NOTHING;
    IF NOT NEW.agendamento THEN
      UPDATE public.notas_fiscais SET agendamento = true WHERE id = NEW.id;
    END IF;
  END IF;
  RETURN NULL;
END $function$;

-- B. Documento de cobrança por nota
CREATE TABLE public.documentos_cobranca_nota (
  nota_id uuid PRIMARY KEY REFERENCES public.notas_fiscais(id),
  tipo text NOT NULL CHECK (tipo IN ('cte','nfse')),
  numero text NOT NULL CHECK (length(btrim(numero)) > 0),
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.documentos_cobranca_nota TO authenticated;
GRANT ALL ON public.documentos_cobranca_nota TO service_role;
ALTER TABLE public.documentos_cobranca_nota ENABLE ROW LEVEL SECURITY;
CREATE POLICY doc_cobranca_read ON public.documentos_cobranca_nota FOR SELECT TO authenticated USING (private.can_write(auth.uid()) OR private.can_finance(auth.uid()));
CREATE POLICY doc_cobranca_insert ON public.documentos_cobranca_nota FOR INSERT TO authenticated WITH CHECK (private.can_write(auth.uid()) OR private.can_finance(auth.uid()));
CREATE POLICY doc_cobranca_update ON public.documentos_cobranca_nota FOR UPDATE TO authenticated USING (private.can_write(auth.uid()) OR private.can_finance(auth.uid())) WITH CHECK (private.can_write(auth.uid()) OR private.can_finance(auth.uid()));
CREATE OR REPLACE FUNCTION public.tg_doc_cobranca() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  NEW.numero := btrim(NEW.numero); NEW.atualizado_por := auth.uid(); NEW.atualizado_em := now();
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('nota',NEW.nota_id,'documento_cobranca',
    format('Documento de cobrança %s nº %s%s', upper(NEW.tipo), NEW.numero, CASE WHEN TG_OP='UPDATE' THEN format(' (antes: %s nº %s)', upper(OLD.tipo), OLD.numero) ELSE '' END), auth.uid());
  RETURN NEW;
END $$;
CREATE TRIGGER doc_cobranca_audit BEFORE INSERT OR UPDATE ON public.documentos_cobranca_nota FOR EACH ROW EXECUTE FUNCTION public.tg_doc_cobranca();

-- C. Agendamentos
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS solicitado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS agendado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS entrada_realizada boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS solicitado_em timestamptz, ADD COLUMN IF NOT EXISTS solicitado_por uuid,
  ADD COLUMN IF NOT EXISTS agendado_em timestamptz, ADD COLUMN IF NOT EXISTS agendado_por uuid,
  ADD COLUMN IF NOT EXISTS entrada_em timestamptz, ADD COLUMN IF NOT EXISTS entrada_por uuid,
  ADD COLUMN IF NOT EXISTS protocolo_path text, ADD COLUMN IF NOT EXISTS protocolo_nome text;
UPDATE public.agendamentos SET solicitado = status <> 'nao_solicitado', agendado = status IN ('confirmado','reagendado'), entrada_realizada = status_recebimento = 'entrada_realizada';

CREATE OR REPLACE FUNCTION public.tg_agendamento_flags() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.solicitado IS DISTINCT FROM OLD.solicitado THEN NEW.solicitado_em := now(); NEW.solicitado_por := auth.uid();
    IF NEW.solicitado AND NEW.data_solicitacao IS NULL THEN NEW.data_solicitacao := now(); END IF; END IF;
  IF NEW.agendado IS DISTINCT FROM OLD.agendado THEN NEW.agendado_em := now(); NEW.agendado_por := auth.uid(); END IF;
  IF NEW.entrada_realizada IS DISTINCT FROM OLD.entrada_realizada THEN NEW.entrada_em := now(); NEW.entrada_por := auth.uid();
    NEW.status_recebimento := CASE WHEN NEW.entrada_realizada THEN 'entrada_realizada'::recebimento_cliente_status ELSE 'aguardando_entrada'::recebimento_cliente_status END; END IF;
  IF (NEW.solicitado IS DISTINCT FROM OLD.solicitado OR NEW.agendado IS DISTINCT FROM OLD.agendado) AND NEW.status <> 'cancelado' THEN
    NEW.status := CASE WHEN NEW.agendado THEN (CASE WHEN OLD.status='reagendado' THEN 'reagendado' ELSE 'confirmado' END)::agendamento_status
                       WHEN NEW.solicitado THEN 'solicitado'::agendamento_status ELSE 'nao_solicitado'::agendamento_status END;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER agendamento_flags BEFORE UPDATE ON public.agendamentos FOR EACH ROW EXECUTE FUNCTION public.tg_agendamento_flags();

-- D. Cargas de saída: mapa e registro pós-viagem
ALTER TABLE public.cargas
  ADD COLUMN IF NOT EXISTS conferente text,
  ADD COLUMN IF NOT EXISTS placa text,
  ADD COLUMN IF NOT EXISTS mapa_modo text NOT NULL DEFAULT 'individual',
  ADD COLUMN IF NOT EXISTS mapa_layout jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS mapa_registro jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS mapa_anexos text[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION public.salvar_mapa_carga(_id uuid, _dados jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c cargas; ids uuid[]; modo text := coalesce(_dados->>'modo','individual'); layout jsonb := coalesce(_dados->'layout','[]'::jsonb);
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  SELECT * INTO c FROM cargas WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carga não encontrada'; END IF;
  IF c.situacao <> 'ativa' THEN RAISE EXCEPTION 'Carga inativa'; END IF;
  IF modo NOT IN ('individual','cliente','personalizado') THEN RAISE EXCEPTION 'Modo de agrupamento inválido'; END IF;
  IF jsonb_typeof(layout) <> 'array' THEN RAISE EXCEPTION 'Sequência inválida'; END IF;
  SELECT array_agg(v::uuid) INTO ids FROM jsonb_array_elements(layout) g, jsonb_array_elements_text(g->'notas') v;
  IF ids IS NOT NULL THEN
    IF cardinality(ids) <> (SELECT count(DISTINCT x) FROM unnest(ids) x) THEN RAISE EXCEPTION 'Uma nota não pode aparecer em mais de uma linha do mapa'; END IF;
    IF EXISTS(SELECT 1 FROM unnest(ids) x WHERE NOT EXISTS(SELECT 1 FROM notas_fiscais n WHERE n.id=x AND n.carga_id=_id)) THEN RAISE EXCEPTION 'O mapa contém nota que não pertence à carga'; END IF;
  END IF;
  UPDATE cargas SET mapa_modo=modo, mapa_layout=layout,
    mapa_registro=CASE WHEN _dados ? 'registro' THEN _dados->'registro' ELSE mapa_registro END,
    conferente=CASE WHEN _dados ? 'conferente' THEN nullif(btrim(_dados->>'conferente'),'') ELSE conferente END,
    placa=CASE WHEN _dados ? 'placa' THEN nullif(upper(btrim(_dados->>'placa')),'') ELSE placa END,
    mapa_anexos=CASE WHEN nullif(_dados->>'anexo','') IS NOT NULL THEN mapa_anexos || (_dados->>'anexo') ELSE mapa_anexos END
  WHERE id=_id;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('carga',_id,'mapa_carregamento','Carga #'||c.numero||': sequência, agrupamentos ou registro do mapa atualizados.',auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.salvar_mapa_carga(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_mapa_carga(uuid,jsonb) TO authenticated;

-- E. Cobranças
CREATE TABLE public.cobrancas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  fornecedor_id uuid REFERENCES public.fornecedores(id),
  fornecedor_nome text NOT NULL,
  enviada_em date NOT NULL,
  valor_total numeric(14,2) NOT NULL CHECK (valor_total >= 0),
  observacao text NOT NULL DEFAULT '',
  situacao text NOT NULL DEFAULT 'enviada' CHECK (situacao IN ('enviada','paga','cancelada')),
  paga_em date,
  cancelada_motivo text,
  created_by uuid, created_by_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.cobranca_itens (
  cobranca_id uuid NOT NULL REFERENCES public.cobrancas(id),
  financeiro_id uuid NOT NULL REFERENCES public.financeiro(id),
  nota_id uuid NOT NULL REFERENCES public.notas_fiscais(id),
  valor numeric(14,2) NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  PRIMARY KEY (cobranca_id, financeiro_id)
);
CREATE UNIQUE INDEX cobranca_itens_financeiro_ativo ON public.cobranca_itens(financeiro_id) WHERE ativo;
CREATE TABLE public.cobranca_pagamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cobranca_id uuid NOT NULL REFERENCES public.cobrancas(id),
  data_pagamento date NOT NULL,
  valor numeric(14,2) NOT NULL CHECK (valor > 0),
  observacao text NOT NULL DEFAULT '',
  comprovante_path text,
  registrado_por uuid, registrado_por_nome text,
  created_at timestamptz NOT NULL DEFAULT now(),
  estornado boolean NOT NULL DEFAULT false,
  estorno_motivo text, estornado_em timestamptz, estornado_por uuid
);
GRANT SELECT ON public.cobrancas, public.cobranca_itens, public.cobranca_pagamentos TO authenticated;
GRANT ALL ON public.cobrancas, public.cobranca_itens, public.cobranca_pagamentos TO service_role;
ALTER TABLE public.cobrancas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cobranca_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cobranca_pagamentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY cobrancas_read ON public.cobrancas FOR SELECT TO authenticated USING (private.can_finance(auth.uid()));
CREATE POLICY cobranca_itens_read ON public.cobranca_itens FOR SELECT TO authenticated USING (private.can_finance(auth.uid()));
CREATE POLICY cobranca_pagamentos_read ON public.cobranca_pagamentos FOR SELECT TO authenticated USING (private.can_finance(auth.uid()));

CREATE OR REPLACE FUNCTION private.cobranca_saldo(_id uuid) RETURNS numeric LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT c.valor_total - coalesce((SELECT sum(valor) FROM cobranca_pagamentos p WHERE p.cobranca_id=c.id AND NOT p.estornado),0) FROM cobrancas c WHERE c.id=_id $$;

CREATE OR REPLACE FUNCTION public.enviar_cobranca(_financeiros uuid[], _data date, _obs text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE f record; forn uuid; forn_nome text; total numeric := 0; cid uuid; first boolean := true; nome text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  IF _financeiros IS NULL OR cardinality(_financeiros)=0 THEN RAISE EXCEPTION 'Selecione as notas'; END IF;
  IF _data IS NULL THEN RAISE EXCEPTION 'Informe a data de envio'; END IF;
  FOR f IN SELECT fi.*, n.status nstatus, n.fornecedor nforn, cf.total ctotal FROM financeiro fi JOIN notas_fiscais n ON n.id=fi.nota_fiscal_id LEFT JOIN calculos_frete cf ON cf.id=fi.calculo_id WHERE fi.id = ANY(_financeiros) ORDER BY fi.id FOR UPDATE OF fi LOOP
    IF f.nstatus <> 'entregue' OR f.previsao THEN RAISE EXCEPTION 'Somente notas com entrega confirmada podem ser cobradas'; END IF;
    IF f.ctotal IS NULL THEN RAISE EXCEPTION 'Há nota com cálculo de frete pendente'; END IF;
    IF EXISTS(SELECT 1 FROM cobranca_itens WHERE financeiro_id=f.id AND ativo) THEN RAISE EXCEPTION 'Nota já incluída em outra cobrança'; END IF;
    IF first THEN forn := f.fornecedor_id; forn_nome := f.nforn; first := false;
    ELSIF forn IS DISTINCT FROM f.fornecedor_id THEN RAISE EXCEPTION 'Uma cobrança deve conter notas de um único fornecedor'; END IF;
    total := total + f.valor_frete;
  END LOOP;
  IF first THEN RAISE EXCEPTION 'Notas não encontradas'; END IF;
  IF cardinality(_financeiros) <> (SELECT count(DISTINCT x) FROM unnest(_financeiros) x) THEN RAISE EXCEPTION 'Nota repetida'; END IF;
  SELECT coalesce(p.nome, p.email) INTO nome FROM profiles p WHERE p.id=auth.uid();
  SELECT coalesce(fo.nome, forn_nome) INTO forn_nome FROM (SELECT forn_nome) x LEFT JOIN fornecedores fo ON fo.id=forn;
  INSERT INTO cobrancas(fornecedor_id,fornecedor_nome,enviada_em,valor_total,observacao,created_by,created_by_nome)
    VALUES(forn,coalesce(forn_nome,'Sem fornecedor'),_data,round(total,2),coalesce(_obs,''),auth.uid(),nome) RETURNING id INTO cid;
  INSERT INTO cobranca_itens(cobranca_id,financeiro_id,nota_id,valor) SELECT cid, fi.id, fi.nota_fiscal_id, fi.valor_frete FROM financeiro fi WHERE fi.id=ANY(_financeiros);
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cid,'enviada',format('Cobrança enviada: %s nota(s), %s', cardinality(_financeiros), round(total,2)),auth.uid());
  RETURN cid;
END $$;

CREATE OR REPLACE FUNCTION public.registrar_pagamento_cobranca(_cobranca uuid, _data date, _valor numeric, _obs text, _path text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c cobrancas; saldo numeric; pid uuid; nome text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  SELECT * INTO c FROM cobrancas WHERE id=_cobranca FOR UPDATE;
  IF NOT FOUND OR c.situacao <> 'enviada' THEN RAISE EXCEPTION 'Cobrança não está aguardando pagamento'; END IF;
  IF _data IS NULL OR _valor IS NULL OR _valor <= 0 THEN RAISE EXCEPTION 'Informe data e valor recebido'; END IF;
  saldo := private.cobranca_saldo(_cobranca);
  IF round(_valor,2) > saldo THEN RAISE EXCEPTION 'Valor maior que o saldo pendente (%)', saldo; END IF;
  SELECT coalesce(p.nome, p.email) INTO nome FROM profiles p WHERE p.id=auth.uid();
  INSERT INTO cobranca_pagamentos(cobranca_id,data_pagamento,valor,observacao,comprovante_path,registrado_por,registrado_por_nome)
    VALUES(_cobranca,_data,round(_valor,2),coalesce(_obs,''),nullif(_path,''),auth.uid(),nome) RETURNING id INTO pid;
  IF private.cobranca_saldo(_cobranca) <= 0 THEN UPDATE cobrancas SET situacao='paga', paga_em=_data WHERE id=_cobranca; END IF;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',_cobranca,'pagamento',format('Pagamento de %s em %s', round(_valor,2), _data),auth.uid());
  RETURN pid;
END $$;

CREATE OR REPLACE FUNCTION public.estornar_pagamento_cobranca(_pagamento uuid, _motivo text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p cobranca_pagamentos;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  IF length(btrim(coalesce(_motivo,''))) < 3 THEN RAISE EXCEPTION 'Informe o motivo'; END IF;
  SELECT * INTO p FROM cobranca_pagamentos WHERE id=_pagamento FOR UPDATE;
  IF NOT FOUND OR p.estornado THEN RAISE EXCEPTION 'Pagamento não encontrado ou já estornado'; END IF;
  PERFORM 1 FROM cobrancas WHERE id=p.cobranca_id FOR UPDATE;
  UPDATE cobranca_pagamentos SET estornado=true, estorno_motivo=btrim(_motivo), estornado_em=now(), estornado_por=auth.uid() WHERE id=_pagamento;
  UPDATE cobrancas SET situacao='enviada', paga_em=NULL WHERE id=p.cobranca_id AND situacao='paga' AND private.cobranca_saldo(p.cobranca_id) > 0;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',p.cobranca_id,'estorno_pagamento',format('Baixa de %s estornada: %s', p.valor, btrim(_motivo)),auth.uid());
END $$;

CREATE OR REPLACE FUNCTION public.cancelar_cobranca(_id uuid, _motivo text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c cobrancas;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  IF length(btrim(coalesce(_motivo,''))) < 3 THEN RAISE EXCEPTION 'Informe o motivo'; END IF;
  SELECT * INTO c FROM cobrancas WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR c.situacao <> 'enviada' THEN RAISE EXCEPTION 'Somente cobranças enviadas podem ser desfeitas'; END IF;
  IF EXISTS(SELECT 1 FROM cobranca_pagamentos WHERE cobranca_id=_id AND NOT estornado) THEN RAISE EXCEPTION 'Estorne os pagamentos antes de desfazer o envio'; END IF;
  UPDATE cobrancas SET situacao='cancelada', cancelada_motivo=btrim(_motivo) WHERE id=_id;
  UPDATE cobranca_itens SET ativo=false WHERE cobranca_id=_id;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',_id,'envio_desfeito','Cobrança #'||c.numero||' desfeita: '||btrim(_motivo)||'. Notas voltaram a Pendentes de envio.',auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.enviar_cobranca(uuid[],date,text), public.registrar_pagamento_cobranca(uuid,date,numeric,text,text), public.estornar_pagamento_cobranca(uuid,text), public.cancelar_cobranca(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enviar_cobranca(uuid[],date,text), public.registrar_pagamento_cobranca(uuid,date,numeric,text,text), public.estornar_pagamento_cobranca(uuid,text), public.cancelar_cobranca(uuid,text) TO authenticated;

-- bloqueia recálculo de nota já em cobrança ativa
CREATE OR REPLACE FUNCTION public.tg_block_billed_recalc() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM cobranca_itens ci JOIN financeiro f ON f.id=ci.financeiro_id WHERE ci.ativo AND f.nota_fiscal_id=NEW.nota_id) THEN
    RAISE EXCEPTION 'Frete já enviado para cobrança: recálculo bloqueado';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER block_billed_recalc BEFORE INSERT ON public.calculos_frete FOR EACH ROW EXECUTE FUNCTION public.tg_block_billed_recalc();

-- F. Comprovantes de coleta/retirada de devoluções
CREATE TABLE public.devolucao_coletas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  modalidade text NOT NULL CHECK (modalidade IN ('coleta','refaturamento','venda','doacao','retirada')),
  dados jsonb NOT NULL DEFAULT '{}'::jsonb,
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  anexos text[] NOT NULL DEFAULT '{}',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.devolucao_coletas TO authenticated;
GRANT ALL ON public.devolucao_coletas TO service_role;
ALTER TABLE public.devolucao_coletas ENABLE ROW LEVEL SECURITY;
CREATE POLICY coletas_read ON public.devolucao_coletas FOR SELECT TO authenticated USING (private.can_write(auth.uid()));
CREATE POLICY coletas_insert ON public.devolucao_coletas FOR INSERT TO authenticated WITH CHECK (private.can_write(auth.uid()) AND anexos = '{}');
CREATE OR REPLACE FUNCTION public.anexar_comprovante_coleta(_id uuid, _path text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  IF nullif(btrim(_path),'') IS NULL THEN RAISE EXCEPTION 'Arquivo inválido'; END IF;
  UPDATE devolucao_coletas SET anexos = anexos || btrim(_path) WHERE id=_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comprovante não encontrado'; END IF;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('devolucao_coleta',_id,'anexo','Comprovante assinado anexado',auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.anexar_comprovante_coleta(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.anexar_comprovante_coleta(uuid,text) TO authenticated;

-- G. Impostos por região no frete
CREATE OR REPLACE FUNCTION private.freight_city_rules(_rules jsonb, _city text, _uf text)
 RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $function$ DECLARE ops jsonb; op jsonb; replace_count int:=0; replacement numeric; capital boolean := lower(trim(coalesce(_city,'')))='teresina' AND upper(trim(coalesce(_uf,'')))='PI'; BEGIN
 SELECT coalesce(jsonb_agg(value-'cidade'-'uf'-'regiao'),'[]') INTO ops FROM jsonb_array_elements(coalesce(_rules->'operacoes','[]'))
  WHERE coalesce(value->>'habilitado','true')<>'false'
   AND (nullif(value->>'cidade','') IS NULL OR lower(trim(value->>'cidade'))=lower(trim(_city)))
   AND (nullif(value->>'uf','') IS NULL OR upper(trim(value->>'uf'))=upper(trim(_uf)))
   AND (nullif(value->>'regiao','') IS NULL
        OR (value->>'regiao'='capital' AND capital)
        OR (value->>'regiao'='interior' AND NOT capital AND upper(trim(coalesce(_uf,'')))='PI')
        OR (value->>'regiao'='interestadual' AND nullif(trim(coalesce(_uf,'')),'') IS NOT NULL AND upper(trim(_uf))<>'PI'));
 FOR op IN SELECT value FROM jsonb_array_elements(ops) WHERE value->>'substitui_base'='true' LOOP IF op->>'tipo'<>'fixo' OR (op->>'valor')::numeric<=0 THEN RAISE EXCEPTION 'Substituição requer tarifa fixa positiva'; END IF; replace_count:=replace_count+1; replacement:=(op->>'valor')::numeric; END LOOP;
 IF replace_count>1 THEN RAISE EXCEPTION 'Mais de uma tarifa substitui a base nesta cidade'; END IF;
 IF replace_count=1 THEN _rules:=_rules||jsonb_build_object('metodo','fixo','tarifa',replacement); END IF;
 SELECT coalesce(jsonb_agg(value),'[]') INTO ops FROM jsonb_array_elements(ops) WHERE coalesce(value->>'substitui_base','false')<>'true';
 RETURN jsonb_set(_rules,'{operacoes}',ops); END $function$;

CREATE OR REPLACE FUNCTION public.simular_frete(_regras jsonb, _peso numeric, _valor numeric, _km numeric DEFAULT NULL::numeric)
 RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $function$ DECLARE metodo text:=_regras->>'metodo'; tarifa numeric:=coalesce((_regras->>'tarifa')::numeric,0); base numeric:=0; total numeric:=0; v numeric; bc numeric; trib numeric:=0; adv numeric:=0; extras numeric:=0; b jsonb; op jsonb; passos jsonb:='[]'; unidade text; BEGIN IF _peso<0 OR _valor<0 THEN RAISE EXCEPTION 'Peso ou valor inválido'; END IF; IF metodo='faixas' THEN IF _km IS NULL THEN RETURN jsonb_build_object('situacao','aguardando_distancia','total',NULL); END IF; SELECT value INTO b FROM jsonb_array_elements(_regras->'faixas') WHERE _km<=(value->>'fim')::numeric AND (_km>(value->>'inicio')::numeric OR (_km=0 AND (value->>'inicio')::numeric=0)) ORDER BY (value->>'inicio')::numeric LIMIT 1; IF b IS NULL THEN RETURN jsonb_build_object('situacao','calculo_pendente','erro','Distância fora das faixas','total',NULL); END IF; tarifa:=(b->>'tarifa')::numeric; unidade:=b->>'unidade'; ELSE unidade:=metodo; END IF; base:=CASE unidade WHEN 'kg' THEN _peso*tarifa WHEN 'tonelada' THEN _peso/1000*tarifa WHEN 'percentual' THEN CASE WHEN _regras->>'base_percentual'='contratual' THEN coalesce((_regras->>'base_contratual')::numeric,0) ELSE _valor END *tarifa/100 WHEN 'fixo' THEN tarifa ELSE NULL END; IF base IS NULL THEN RETURN jsonb_build_object('situacao','calculo_pendente','total',NULL); END IF; total:=base; FOR op IN SELECT value FROM jsonb_array_elements(coalesce(_regras->'operacoes','[]')) LOOP bc:=CASE op->>'base' WHEN 'nf' THEN _valor WHEN 'frete' THEN base WHEN 'contratual' THEN coalesce((_regras->>'base_contratual')::numeric,0) ELSE total END; IF op->>'uf' IS NOT NULL OR op->>'cidade' IS NOT NULL OR op->>'regiao' IS NOT NULL THEN CONTINUE; END IF; v:=(op->>'valor')::numeric; IF op->>'tipo'='minimo' THEN v:=greatest(v-total,0); ELSIF op->>'tipo'<>'fixo' THEN IF op->>'por_dentro'='true' THEN IF v>=100 THEN RAISE EXCEPTION 'Percentual inválido'; END IF; v:=bc/(1-v/100)-bc; ELSE v:=bc*v/100; END IF; END IF; total:=total+v; IF op->>'tipo' IN ('icms','iss') THEN trib:=trib+v; ELSIF op->>'tipo'='percentual' THEN adv:=adv+v; ELSE extras:=extras+v; END IF; passos:=passos||jsonb_build_array(jsonb_build_object('nome',op->>'nome','tipo',op->>'tipo','base',bc,'valor',round(v,2))); END LOOP; total:=greatest(total,coalesce((_regras->>'minimo')::numeric,0)); RETURN jsonb_build_object('situacao','pre_calculado','peso',_peso,'valor_nf',_valor,'distancia',_km,'faixa',b,'tarifa',tarifa,'base',round(base,2),'ad_valorem',round(adv,2),'adicionais',round(extras,2),'tributos',round(trib,2),'passos',passos,'total',round(total,2)); END $function$;
