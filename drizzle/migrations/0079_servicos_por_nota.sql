CREATE TABLE public.nota_servicos (
  nota_id uuid PRIMARY KEY REFERENCES public.notas_fiscais(id) ON DELETE CASCADE,
  descarga numeric CHECK (descarga IS NULL OR descarga >= 0),
  diaria numeric CHECK (diaria IS NULL OR diaria >= 0),
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.nota_servicos TO authenticated;
GRANT ALL ON public.nota_servicos TO service_role;
ALTER TABLE public.nota_servicos ENABLE ROW LEVEL SECURITY;
CREATE POLICY nota_servicos_read ON public.nota_servicos FOR SELECT TO authenticated USING ((select private.can_finance((select auth.uid()))));

CREATE OR REPLACE FUNCTION public.definir_servico_nota(_nota uuid, _campo text, _valor numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  IF _campo NOT IN ('descarga','diaria') THEN RAISE EXCEPTION 'Serviço inválido'; END IF;
  IF _valor < 0 THEN RAISE EXCEPTION 'Informe um valor válido'; END IF;
  PERFORM 1 FROM notas_fiscais WHERE id=_nota;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nota não encontrada'; END IF;
  v := round(_valor, 2);
  INSERT INTO nota_servicos(nota_id, descarga, diaria, atualizado_por, atualizado_em)
    VALUES(_nota, CASE WHEN _campo='descarga' THEN v END, CASE WHEN _campo='diaria' THEN v END, auth.uid(), now())
  ON CONFLICT(nota_id) DO UPDATE SET
    descarga = CASE WHEN _campo='descarga' THEN v ELSE nota_servicos.descarga END,
    diaria = CASE WHEN _campo='diaria' THEN v ELSE nota_servicos.diaria END,
    atualizado_por = auth.uid(), atualizado_em = now();
END $function$;
REVOKE ALL ON FUNCTION public.definir_servico_nota(uuid,text,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_servico_nota(uuid,text,numeric) TO authenticated, service_role;