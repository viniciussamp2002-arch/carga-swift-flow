CREATE TABLE public.assistente_montagem_orientacoes (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  texto text NOT NULL DEFAULT '' CHECK (char_length(texto) <= 4000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  updated_by_nome text
);
COMMENT ON TABLE public.assistente_montagem_orientacoes IS 'Single row: standing office guidance sent to the load-assembly assistant. Guidance only; never changes notes or loads.';

GRANT SELECT, INSERT, UPDATE ON public.assistente_montagem_orientacoes TO authenticated;
GRANT ALL ON public.assistente_montagem_orientacoes TO service_role;
ALTER TABLE public.assistente_montagem_orientacoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY assistente_montagem_orientacoes_read ON public.assistente_montagem_orientacoes FOR SELECT TO authenticated
  USING ((SELECT private.can_write((SELECT auth.uid()))));
CREATE POLICY assistente_montagem_orientacoes_insert ON public.assistente_montagem_orientacoes FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.can_write((SELECT auth.uid()))));
CREATE POLICY assistente_montagem_orientacoes_update ON public.assistente_montagem_orientacoes FOR UPDATE TO authenticated
  USING ((SELECT private.can_write((SELECT auth.uid())))) WITH CHECK ((SELECT private.can_write((SELECT auth.uid()))));

CREATE OR REPLACE FUNCTION public.tg_assistente_orientacoes_autor() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  NEW.id := true;
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  SELECT coalesce(nullif(pr.nome,''), pr.email) INTO NEW.updated_by_nome FROM profiles pr WHERE pr.id = auth.uid();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_assistente_orientacoes_autor() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER assistente_orientacoes_autor BEFORE INSERT OR UPDATE ON public.assistente_montagem_orientacoes
  FOR EACH ROW EXECUTE FUNCTION public.tg_assistente_orientacoes_autor();