ALTER POLICY pagamento_itens_finance ON public.cobranca_pagamento_itens USING ((select private.can_finance((select auth.uid()))));
CREATE FUNCTION public.tg_pagamento_documentos_piracanjuba13() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM cobrancas c WHERE c.id=NEW.cobranca_id AND private.is_piracanjuba13(c.fornecedor_id)) AND NEW.pedido_documentos IS NULL THEN
  RAISE EXCEPTION 'Na Piracanjuba-13, selecione os CT-es / NFS-es pagos para dar baixa';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pagamento_documentos_piracanjuba13 BEFORE INSERT ON public.cobranca_pagamentos FOR EACH ROW EXECUTE FUNCTION public.tg_pagamento_documentos_piracanjuba13();