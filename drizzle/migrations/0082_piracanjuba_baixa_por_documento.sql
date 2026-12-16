CREATE FUNCTION private.is_piracanjuba(_fornecedor uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.fornecedores WHERE id=_fornecedor AND regexp_replace(cnpj,'[^0-9]','','g') IN ('02089969000530','02089969001340'))
$$;
REVOKE ALL ON FUNCTION private.is_piracanjuba(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.is_piracanjuba(uuid) TO authenticated,service_role;
DO $migration$
DECLARE target regprocedure; definition text;
BEGIN
 FOREACH target IN ARRAY ARRAY['public.enviar_cobranca_titulo(uuid[],date,text,text)'::regprocedure,'public.quitar_documentos_cobranca(uuid[],date,text,uuid)'::regprocedure,'public.tg_pagamento_documentos_piracanjuba13()'::regprocedure] LOOP
  definition := pg_get_functiondef(target);
  IF position('private.is_piracanjuba13(' IN definition)=0 THEN RAISE EXCEPTION 'Regra esperada de fornecedor não encontrada em %',target; END IF;
  definition := replace(definition,'private.is_piracanjuba13(','private.is_piracanjuba(');
  definition := replace(definition,'Este envio é exclusivo da Piracanjuba-13','Este envio é exclusivo da Piracanjuba e Piracanjuba-13');
  definition := replace(definition,'Seleção inválida para a Piracanjuba-13','Seleção inválida para a Piracanjuba ou Piracanjuba-13');
  definition := replace(definition,'Na Piracanjuba-13, selecione','Na Piracanjuba e Piracanjuba-13, selecione');
  EXECUTE definition;
 END LOOP;
END $migration$;
COMMENT ON FUNCTION private.is_piracanjuba(uuid) IS 'Suppliers eligible for titled sends and document-specific payment allocation; preserves branch-specific legacy helper semantics.';