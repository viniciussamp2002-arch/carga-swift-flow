ALTER TABLE public.cobrancas ADD COLUMN boleto_numero text;
ALTER TABLE public.cobrancas ADD COLUMN boleto_vencimento date;

CREATE FUNCTION private.is_paqueta(_fornecedor uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT EXISTS(
    SELECT 1 FROM fornecedores
    WHERE id=_fornecedor
      AND left(regexp_replace(cnpj,'[^0-9]','','g'),8)='14515522'
  )
$$;

CREATE FUNCTION public.tg_cobranca_paqueta_boleto() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP='INSERT' AND private.is_paqueta(NEW.fornecedor_id) THEN
    IF nullif(btrim(coalesce(NEW.titulo,'')),'') IS NULL OR length(btrim(NEW.titulo))>100 THEN
      RAISE EXCEPTION 'Informe o título do envio do Paquetá (até 100 caracteres)';
    END IF;
    IF nullif(btrim(coalesce(NEW.boleto_numero,'')),'') IS NULL OR length(btrim(NEW.boleto_numero))>100 THEN
      RAISE EXCEPTION 'Informe o número do boleto do Paquetá (até 100 caracteres)';
    END IF;
    IF NEW.boleto_vencimento IS NULL THEN
      RAISE EXCEPTION 'Informe a data de vencimento do boleto do Paquetá';
    END IF;
  ELSIF TG_OP='UPDATE' AND private.is_paqueta(NEW.fornecedor_id) AND (
    NEW.titulo IS DISTINCT FROM OLD.titulo OR
    NEW.boleto_numero IS DISTINCT FROM OLD.boleto_numero OR
    NEW.boleto_vencimento IS DISTINCT FROM OLD.boleto_vencimento
  ) THEN
    RAISE EXCEPTION 'O título e o boleto enviados são imutáveis';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER cobranca_paqueta_boleto
BEFORE INSERT OR UPDATE ON public.cobrancas
FOR EACH ROW EXECUTE FUNCTION public.tg_cobranca_paqueta_boleto();

CREATE FUNCTION public.enviar_cobranca_paqueta(
  _financeiros uuid[],
  _data date,
  _obs text,
  _titulo text,
  _boleto_numero text,
  _boleto_vencimento date
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  f record;
  forn uuid;
  forn_nome text;
  total numeric := 0;
  cid uuid;
  first boolean := true;
  nome text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN
    RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501';
  END IF;
  IF _financeiros IS NULL OR cardinality(_financeiros)=0 THEN
    RAISE EXCEPTION 'Selecione as notas';
  END IF;
  IF cardinality(_financeiros)<>(SELECT count(DISTINCT x) FROM unnest(_financeiros) x) THEN
    RAISE EXCEPTION 'Nota repetida';
  END IF;
  IF (SELECT count(*) FROM financeiro WHERE id=ANY(_financeiros))<>cardinality(_financeiros) THEN
    RAISE EXCEPTION 'Seleção inválida';
  END IF;
  IF _data IS NULL THEN RAISE EXCEPTION 'Informe a data de envio'; END IF;
  IF nullif(btrim(coalesce(_titulo,'')),'') IS NULL OR length(btrim(_titulo))>100 THEN
    RAISE EXCEPTION 'Informe o título do envio (até 100 caracteres)';
  END IF;
  IF nullif(btrim(coalesce(_boleto_numero,'')),'') IS NULL OR length(btrim(_boleto_numero))>100 THEN
    RAISE EXCEPTION 'Informe o número do boleto (até 100 caracteres)';
  END IF;
  IF _boleto_vencimento IS NULL THEN RAISE EXCEPTION 'Informe a data de vencimento do boleto'; END IF;

  FOR f IN
    SELECT fi.*, n.status nstatus, n.fornecedor nforn, cf.total ctotal
    FROM financeiro fi
    JOIN notas_fiscais n ON n.id=fi.nota_fiscal_id
    LEFT JOIN calculos_frete cf ON cf.id=fi.calculo_id
    WHERE fi.id=ANY(_financeiros)
    ORDER BY fi.id
    FOR UPDATE OF fi
  LOOP
    IF f.nstatus<>'entregue' OR f.previsao THEN
      RAISE EXCEPTION 'Somente notas com entrega confirmada podem ser cobradas';
    END IF;
    IF f.ctotal IS NULL THEN RAISE EXCEPTION 'Há nota com cálculo de frete pendente'; END IF;
    IF EXISTS(SELECT 1 FROM cobranca_itens WHERE financeiro_id=f.id AND ativo) THEN
      RAISE EXCEPTION 'Nota já incluída em outra cobrança';
    END IF;
    IF first THEN
      forn:=f.fornecedor_id;
      forn_nome:=f.nforn;
      first:=false;
    ELSIF forn IS DISTINCT FROM f.fornecedor_id THEN
      RAISE EXCEPTION 'Uma cobrança deve conter notas de um único fornecedor';
    END IF;
    total:=total+f.valor_frete;
  END LOOP;
  IF first OR NOT private.is_paqueta(forn) THEN
    RAISE EXCEPTION 'Este envio é exclusivo do Paquetá';
  END IF;

  SELECT coalesce(p.nome,p.email) INTO nome FROM profiles p WHERE p.id=auth.uid();
  forn_nome:=coalesce((SELECT fo.nome FROM fornecedores fo WHERE fo.id=forn),forn_nome);
  INSERT INTO cobrancas(
    fornecedor_id,fornecedor_nome,enviada_em,valor_total,observacao,
    created_by,created_by_nome,titulo,boleto_numero,boleto_vencimento
  ) VALUES(
    forn,coalesce(forn_nome,'Sem fornecedor'),_data,round(total,2),coalesce(_obs,''),
    auth.uid(),nome,btrim(_titulo),btrim(_boleto_numero),_boleto_vencimento
  ) RETURNING id INTO cid;
  INSERT INTO cobranca_itens(cobranca_id,financeiro_id,nota_id,valor)
    SELECT cid,fi.id,fi.nota_fiscal_id,fi.valor_frete
    FROM financeiro fi WHERE fi.id=ANY(_financeiros);
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
    VALUES('cobranca',cid,'enviada',format(
      'Cobrança Paquetá enviada: %s nota(s), %s; título %s; boleto %s; vencimento %s',
      cardinality(_financeiros),round(total,2),btrim(_titulo),btrim(_boleto_numero),_boleto_vencimento
    ),auth.uid());
  RETURN cid;
END
$$;

REVOKE ALL ON FUNCTION public.enviar_cobranca_paqueta(uuid[],date,text,text,text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.enviar_cobranca_paqueta(uuid[],date,text,text,text,date) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.tg_cobranca_paqueta_boleto() FROM PUBLIC,anon,authenticated;
