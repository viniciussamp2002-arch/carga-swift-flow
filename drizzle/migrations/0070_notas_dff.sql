CREATE TABLE public.notas_dff (
  nota_id uuid PRIMARY KEY REFERENCES public.notas_fiscais(id),
  dff text NOT NULL DEFAULT '',
  atualizado_por uuid DEFAULT auth.uid(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.notas_dff TO authenticated;
GRANT ALL ON public.notas_dff TO service_role;
ALTER TABLE public.notas_dff ENABLE ROW LEVEL SECURITY;
CREATE POLICY notas_dff_read ON public.notas_dff FOR SELECT TO authenticated
  USING (private.can_write(auth.uid()) OR private.can_finance(auth.uid()));
CREATE POLICY notas_dff_insert ON public.notas_dff FOR INSERT TO authenticated
  WITH CHECK (private.can_write(auth.uid()) OR private.can_finance(auth.uid()));
CREATE POLICY notas_dff_update ON public.notas_dff FOR UPDATE TO authenticated
  USING (private.can_write(auth.uid()) OR private.can_finance(auth.uid()))
  WITH CHECK (private.can_write(auth.uid()) OR private.can_finance(auth.uid()));
CREATE OR REPLACE FUNCTION public.tg_notas_dff_autor() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.dff := btrim(NEW.dff);
  NEW.atualizado_por := auth.uid();
  NEW.atualizado_em := now();
  RETURN NEW;
END $$;
CREATE TRIGGER notas_dff_autor BEFORE INSERT OR UPDATE ON public.notas_dff
  FOR EACH ROW EXECUTE FUNCTION public.tg_notas_dff_autor();