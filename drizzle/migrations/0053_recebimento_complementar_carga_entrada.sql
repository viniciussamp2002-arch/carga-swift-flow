CREATE OR REPLACE FUNCTION public.confirmar_chegada(_carga uuid, _quando timestamptz, _obs text, _notas uuid[])
RETURNS public.entrada_status
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE c public.cargas_entrada; total int; recebidas int; novas int; st public.entrada_status; nome text;
BEGIN
  IF auth.uid() IS NULL OR NOT (private.can_write(auth.uid()) OR private.can_receive(auth.uid())) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  SELECT * INTO c FROM public.cargas_entrada WHERE id = _carga FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carga de entrada não encontrada'; END IF;
  IF c.situacao <> 'ativa' OR c.status = 'cancelada' THEN RAISE EXCEPTION 'Carga inativa: recebimento e vínculos preservados'; END IF;
  IF _quando IS NULL THEN RAISE EXCEPTION 'Informe a data do recebimento'; END IF;
  IF coalesce(cardinality(_notas),0)=0 THEN RETURN c.status; END IF;
  IF EXISTS (SELECT 1 FROM unnest(_notas) n(id) WHERE NOT EXISTS (SELECT 1 FROM public.notas_fiscais nf WHERE nf.id=n.id AND nf.carga_entrada_id=_carga)) THEN RAISE EXCEPTION 'Selecione somente notas desta carga'; END IF;
  SELECT coalesce(nullif(p.nome,''), p.email) INTO nome FROM public.profiles p WHERE p.id = auth.uid();
  UPDATE public.notas_fiscais SET recebida = true, recebida_em = _quando, recebida_por = auth.uid(),
    recebida_por_nome = nome, data_chegada = (_quando AT TIME ZONE 'America/Sao_Paulo')::date
  WHERE carga_entrada_id = _carga AND recebida = false AND id = ANY(_notas);
  GET DIAGNOSTICS novas = ROW_COUNT;
  IF novas=0 THEN RETURN c.status; END IF;
  SELECT count(*), count(*) FILTER (WHERE recebida) INTO total, recebidas FROM public.notas_fiscais WHERE carga_entrada_id = _carga;
  st := CASE WHEN recebidas >= total THEN 'recebida'::public.entrada_status ELSE 'recebida_parcial'::public.entrada_status END;
  UPDATE public.cargas_entrada SET status = st, data_chegada = coalesce(data_chegada, _quando),
    recebido_por = CASE WHEN c.data_chegada IS NULL THEN auth.uid() ELSE c.recebido_por END,
    recebido_por_nome = CASE WHEN c.data_chegada IS NULL THEN nome ELSE c.recebido_por_nome END,
    obs_recebimento = CASE WHEN c.data_chegada IS NULL THEN coalesce(_obs, obs_recebimento) ELSE c.obs_recebimento END
  WHERE id = _carga;
  INSERT INTO public.historico(entidade, entidade_id, acao, descricao, user_id)
  VALUES ('carga_entrada', _carga, 'chegada', format('%s: %s nova(s) nota(s); %s de %s recebidas. Data: %s. %s', CASE WHEN c.data_chegada IS NULL THEN 'Chegada confirmada' ELSE 'Recebimento complementar' END, novas, recebidas, total, _quando, coalesce(_obs,'')), auth.uid());
  RETURN st;
END $function$;
REVOKE ALL ON FUNCTION public.confirmar_chegada(uuid,timestamptz,text,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirmar_chegada(uuid,timestamptz,text,uuid[]) TO authenticated, service_role;