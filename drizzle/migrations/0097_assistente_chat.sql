CREATE TABLE public.assistente_mensagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  papel text NOT NULL CHECK (papel IN ('user','assistant')),
  texto text NOT NULL CHECK (char_length(texto) BETWEEN 1 AND 12000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistente_mensagens_user_idx ON public.assistente_mensagens (user_id, created_at DESC);
GRANT SELECT, INSERT, DELETE ON public.assistente_mensagens TO authenticated;
ALTER TABLE public.assistente_mensagens ENABLE ROW LEVEL SECURITY;
CREATE POLICY assistente_mensagens_read ON public.assistente_mensagens FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY assistente_mensagens_insert ON public.assistente_mensagens FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT private.active_user((SELECT auth.uid()))));
CREATE POLICY assistente_mensagens_delete ON public.assistente_mensagens FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE TABLE public.assistente_lembretes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  texto text NOT NULL CHECK (char_length(btrim(texto)) BETWEEN 1 AND 500),
  para_quando date,
  concluido_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistente_lembretes_user_idx ON public.assistente_lembretes (user_id) WHERE concluido_em IS NULL;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.assistente_lembretes TO authenticated;
ALTER TABLE public.assistente_lembretes ENABLE ROW LEVEL SECURITY;
CREATE POLICY assistente_lembretes_read ON public.assistente_lembretes FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY assistente_lembretes_insert ON public.assistente_lembretes FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT private.active_user((SELECT auth.uid()))));
CREATE POLICY assistente_lembretes_update ON public.assistente_lembretes FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY assistente_lembretes_delete ON public.assistente_lembretes FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE TABLE public.assistente_aprendizados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  texto text NOT NULL CHECK (char_length(btrim(texto)) BETWEEN 1 AND 600),
  ativo boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_by_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.assistente_aprendizados TO authenticated;
ALTER TABLE public.assistente_aprendizados ENABLE ROW LEVEL SECURITY;
CREATE POLICY assistente_aprendizados_read ON public.assistente_aprendizados FOR SELECT TO authenticated
  USING ((SELECT private.can_write((SELECT auth.uid()))) OR (SELECT private.can_finance((SELECT auth.uid()))) OR (SELECT private.can_receive((SELECT auth.uid()))));
CREATE POLICY assistente_aprendizados_insert ON public.assistente_aprendizados FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.can_write((SELECT auth.uid()))));
CREATE POLICY assistente_aprendizados_update ON public.assistente_aprendizados FOR UPDATE TO authenticated
  USING ((SELECT private.can_write((SELECT auth.uid())))) WITH CHECK ((SELECT private.can_write((SELECT auth.uid()))));

-- The author is recorded by the database, and a saved learning keeps its text and author: it can only be switched off.
CREATE OR REPLACE FUNCTION public.tg_assistente_aprendizado_autor() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    NEW.created_by := auth.uid();
    SELECT coalesce(nullif(pr.nome,''), pr.email) INTO NEW.created_by_nome FROM profiles pr WHERE pr.id = auth.uid();
  ELSE
    NEW.texto := OLD.texto; NEW.created_by := OLD.created_by; NEW.created_by_nome := OLD.created_by_nome; NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_assistente_aprendizado_autor() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER assistente_aprendizado_autor BEFORE INSERT OR UPDATE ON public.assistente_aprendizados
  FOR EACH ROW EXECUTE FUNCTION public.tg_assistente_aprendizado_autor();