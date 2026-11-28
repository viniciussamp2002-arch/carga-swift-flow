CREATE OR REPLACE FUNCTION public.portal_cargas()
RETURNS TABLE(id uuid, numero integer, status public.carga_status)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT c.id, c.numero, c.status
  FROM public.cargas c
  WHERE c.motorista_id = private.driver_id(auth.uid())
    AND private.has_role(auth.uid(), 'motorista')
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.status_acesso = 'ativo')
    AND c.situacao = 'ativa'
    AND c.status <> 'finalizada'
    AND c.data_finalizacao IS NULL
  ORDER BY c.numero;
$$;
REVOKE ALL ON FUNCTION public.portal_cargas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_cargas() TO authenticated;
DROP POLICY IF EXISTS cargas_select_driver ON public.cargas;