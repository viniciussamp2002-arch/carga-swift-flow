CREATE OR REPLACE FUNCTION public.apelidos_clientes(_cnpjs text[]) RETURNS TABLE(cnpj text, apelido text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT regexp_replace(c.cnpj,'\D','','g'), c.apelido FROM clientes_agendamento c
  WHERE private.active_user(auth.uid()) AND c.ativo AND btrim(c.apelido) <> ''
    AND regexp_replace(c.cnpj,'\D','','g') = ANY(SELECT regexp_replace(x,'\D','','g') FROM unnest(_cnpjs) x)
$$;
REVOKE ALL ON FUNCTION public.apelidos_clientes(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apelidos_clientes(text[]) TO authenticated;