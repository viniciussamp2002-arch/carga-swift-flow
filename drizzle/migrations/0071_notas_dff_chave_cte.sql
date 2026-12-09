ALTER TABLE public.notas_dff ADD COLUMN chave_cte text NOT NULL DEFAULT '' CHECK (chave_cte = '' OR chave_cte ~ '^[0-9]{44}$');

CREATE OR REPLACE FUNCTION public.tg_doc_cobranca_limpa_chave() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.numero IS NOT DISTINCT FROM OLD.numero AND NEW.tipo IS NOT DISTINCT FROM OLD.tipo THEN
    RETURN NULL;
  END IF;
  UPDATE public.notas_dff SET chave_cte = '' WHERE nota_id = COALESCE(NEW.nota_id, OLD.nota_id) AND chave_cte <> '';
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.tg_doc_cobranca_limpa_chave() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER doc_cobranca_limpa_chave AFTER INSERT OR UPDATE OR DELETE ON public.documentos_cobranca_nota
  FOR EACH ROW EXECUTE FUNCTION public.tg_doc_cobranca_limpa_chave();