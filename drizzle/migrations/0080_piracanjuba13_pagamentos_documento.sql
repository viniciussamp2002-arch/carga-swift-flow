ALTER TABLE public.cobrancas ADD COLUMN titulo text;
ALTER TABLE public.cobranca_itens ADD COLUMN documento_tipo text;
ALTER TABLE public.cobranca_itens ADD COLUMN documento_numero text;
UPDATE public.cobranca_itens i SET documento_tipo=d.tipo,documento_numero=d.numero FROM public.documentos_cobranca_nota d WHERE d.nota_id=i.nota_id;
CREATE TABLE public.cobranca_pagamento_itens (
 pagamento_id uuid NOT NULL REFERENCES public.cobranca_pagamentos(id),
 cobranca_id uuid NOT NULL,
 financeiro_id uuid NOT NULL,
 valor numeric(14,2) NOT NULL CHECK(valor >= 0),
 PRIMARY KEY(pagamento_id,financeiro_id),
 FOREIGN KEY(cobranca_id,financeiro_id) REFERENCES public.cobranca_itens(cobranca_id,financeiro_id)
);
CREATE INDEX cobranca_pagamento_itens_fin_idx ON public.cobranca_pagamento_itens(cobranca_id,financeiro_id);
GRANT SELECT ON public.cobranca_pagamento_itens TO authenticated;
GRANT ALL ON public.cobranca_pagamento_itens TO service_role;
ALTER TABLE public.cobranca_pagamento_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY pagamento_itens_finance ON public.cobranca_pagamento_itens FOR SELECT TO authenticated USING(private.can_finance(auth.uid()));
CREATE FUNCTION public.tg_cobranca_documento_snapshot() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT d.tipo,d.numero INTO NEW.documento_tipo,NEW.documento_numero FROM documentos_cobranca_nota d WHERE d.nota_id=NEW.nota_id;
 ELSIF NEW.documento_tipo IS DISTINCT FROM OLD.documento_tipo OR NEW.documento_numero IS DISTINCT FROM OLD.documento_numero OR NEW.valor IS DISTINCT FROM OLD.valor OR NEW.nota_id IS DISTINCT FROM OLD.nota_id OR NEW.financeiro_id IS DISTINCT FROM OLD.financeiro_id OR NEW.cobranca_id IS DISTINCT FROM OLD.cobranca_id THEN
  RAISE EXCEPTION 'O documento e o valor enviados são imutáveis';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cobranca_documento_snapshot BEFORE INSERT OR UPDATE ON public.cobranca_itens FOR EACH ROW EXECUTE FUNCTION public.tg_cobranca_documento_snapshot();
CREATE FUNCTION private.is_piracanjuba13(_fornecedor uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM fornecedores WHERE id=_fornecedor AND regexp_replace(cnpj,'[^0-9]','','g')='02089969001340')
$$;
CREATE FUNCTION public.enviar_cobranca_titulo(_financeiros uuid[],_data date,_obs text,_titulo text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF length(btrim(coalesce(_titulo,'')))=0 OR length(btrim(_titulo))>100 THEN RAISE EXCEPTION 'Informe o número do título (até 100 caracteres)'; END IF;
 IF _financeiros IS NULL OR cardinality(_financeiros)=0 OR (SELECT count(*) FROM financeiro WHERE id=ANY(_financeiros))<>cardinality(_financeiros) THEN RAISE EXCEPTION 'Seleção inválida'; END IF;
 IF EXISTS(SELECT 1 FROM financeiro f WHERE f.id=ANY(_financeiros) AND NOT private.is_piracanjuba13(f.fornecedor_id)) THEN RAISE EXCEPTION 'Este envio é exclusivo da Piracanjuba-13'; END IF;
 IF EXISTS(SELECT 1 FROM financeiro f LEFT JOIN documentos_cobranca_nota d ON d.nota_id=f.nota_fiscal_id WHERE f.id=ANY(_financeiros) AND nullif(btrim(d.numero),'') IS NULL) THEN RAISE EXCEPTION 'Informe o CT-e / NFS-e de todas as notas antes do envio'; END IF;
 cid:=public.enviar_cobranca(_financeiros,_data,_obs);
 UPDATE cobrancas SET titulo=btrim(_titulo) WHERE id=cid;
 INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cid,'titulo_envio','Título do envio: '||btrim(_titulo),auth.uid());
 RETURN cid;
END $$;
CREATE FUNCTION public.quitar_documentos_cobranca(_financeiros uuid[],_data date,_obs text,_pedido uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c record; i record; saldo numeric; total numeric; pid uuid; nome text; qtd integer:=0;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF _data IS NULL OR _pedido IS NULL OR _financeiros IS NULL OR cardinality(_financeiros)=0 THEN RAISE EXCEPTION 'Informe os documentos e a data do pagamento'; END IF;
 IF cardinality(_financeiros)<>(SELECT count(DISTINCT x) FROM unnest(_financeiros) x) THEN RAISE EXCEPTION 'Documento repetido'; END IF;
 -- Parent locks serialize payment, cancellation and selection for every selected charge.
 PERFORM 1 FROM cobrancas cb WHERE cb.id IN(SELECT ci.cobranca_id FROM cobranca_itens ci WHERE ci.ativo AND ci.financeiro_id=ANY(_financeiros)) ORDER BY cb.id FOR UPDATE;
 IF (SELECT count(*) FROM cobranca_itens ci JOIN cobrancas cb ON cb.id=ci.cobranca_id WHERE ci.ativo AND ci.financeiro_id=ANY(_financeiros) AND cb.situacao<>'cancelada' AND private.is_piracanjuba13(cb.fornecedor_id))<>cardinality(_financeiros) THEN RAISE EXCEPTION 'Seleção inválida para a Piracanjuba-13'; END IF;
 IF EXISTS(SELECT 1 FROM cobranca_itens chosen JOIN cobranca_itens other ON other.cobranca_id=chosen.cobranca_id AND other.ativo AND other.documento_tipo=chosen.documento_tipo AND other.documento_numero=chosen.documento_numero WHERE chosen.ativo AND chosen.financeiro_id=ANY(_financeiros) AND NOT other.financeiro_id=ANY(_financeiros)) THEN RAISE EXCEPTION 'Selecione todas as notas do mesmo CT-e / NFS-e'; END IF;
 -- Never guess which document an older lump-sum payment covered.
 IF EXISTS(SELECT 1 FROM cobranca_pagamentos p WHERE NOT p.estornado AND p.cobranca_id IN(SELECT ci.cobranca_id FROM cobranca_itens ci WHERE ci.ativo AND ci.financeiro_id=ANY(_financeiros)) AND NOT EXISTS(SELECT 1 FROM cobranca_pagamento_itens a WHERE a.pagamento_id=p.id)) THEN RAISE EXCEPTION 'Há pagamento antigo sem identificação de documento. Estorne-o antes de baixar documentos individualmente'; END IF;
 SELECT coalesce(p.nome,p.email) INTO nome FROM profiles p WHERE p.id=auth.uid();
 FOR c IN SELECT cb.* FROM cobrancas cb WHERE cb.id IN(SELECT ci.cobranca_id FROM cobranca_itens ci WHERE ci.ativo AND ci.financeiro_id=ANY(_financeiros)) ORDER BY cb.id LOOP
  -- Stable idempotency token is stored with each payment, using a unique per-charge request key.
  IF EXISTS(SELECT 1 FROM cobranca_pagamentos p WHERE p.cobranca_id=c.id AND p.pedido_documentos=_pedido) THEN CONTINUE; END IF;
  IF c.situacao<>'enviada' THEN RAISE EXCEPTION 'Cobrança não está aguardando pagamento'; END IF;
  total:=0;
  FOR i IN SELECT ci.* FROM cobranca_itens ci WHERE ci.cobranca_id=c.id AND ci.ativo AND ci.financeiro_id=ANY(_financeiros) ORDER BY ci.financeiro_id LOOP
   saldo:=i.valor-coalesce((SELECT sum(a.valor) FROM cobranca_pagamento_itens a JOIN cobranca_pagamentos p ON p.id=a.pagamento_id WHERE a.cobranca_id=c.id AND a.financeiro_id=i.financeiro_id AND NOT p.estornado),0);
   IF saldo<0 THEN RAISE EXCEPTION 'Saldo do documento inválido'; END IF;
   total:=total+saldo;
  END LOOP;
  IF total<=0 OR total>private.cobranca_saldo(c.id) THEN RAISE EXCEPTION 'Os documentos selecionados já estão pagos ou têm saldo inválido'; END IF;
  INSERT INTO cobranca_pagamentos(cobranca_id,data_pagamento,valor,observacao,registrado_por,registrado_por_nome,pedido_documentos) VALUES(c.id,_data,total,coalesce(_obs,''),auth.uid(),nome,_pedido) RETURNING id INTO pid;
  INSERT INTO cobranca_pagamento_itens(pagamento_id,cobranca_id,financeiro_id,valor)
   SELECT pid,ci.cobranca_id,ci.financeiro_id,ci.valor-coalesce((SELECT sum(a.valor) FROM cobranca_pagamento_itens a JOIN cobranca_pagamentos p ON p.id=a.pagamento_id WHERE a.cobranca_id=ci.cobranca_id AND a.financeiro_id=ci.financeiro_id AND NOT p.estornado),0) FROM cobranca_itens ci WHERE ci.cobranca_id=c.id AND ci.ativo AND ci.financeiro_id=ANY(_financeiros);
  IF private.cobranca_saldo(c.id)<=0 THEN UPDATE cobrancas SET situacao='paga',paga_em=_data WHERE id=c.id; END IF;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',c.id,'pagamento_documentos',format('Pagamento por documento de %s em %s',total,_data),auth.uid());
  qtd:=qtd+1;
 END LOOP;
 RETURN qtd;
END $$;
ALTER TABLE public.cobranca_pagamentos ADD COLUMN pedido_documentos uuid;
CREATE UNIQUE INDEX cobranca_pagamentos_pedido_documentos ON public.cobranca_pagamentos(cobranca_id,pedido_documentos) WHERE pedido_documentos IS NOT NULL;
REVOKE ALL ON FUNCTION public.enviar_cobranca_titulo(uuid[],date,text,text),public.quitar_documentos_cobranca(uuid[],date,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.enviar_cobranca_titulo(uuid[],date,text,text),public.quitar_documentos_cobranca(uuid[],date,text,uuid) TO authenticated,service_role;