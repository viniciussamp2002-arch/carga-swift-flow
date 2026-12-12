DROP POLICY frete_pallets_read ON public.frete_pallets;
CREATE POLICY frete_pallets_read ON public.frete_pallets FOR SELECT TO authenticated USING ((select private.can_finance((select auth.uid()))));

CREATE OR REPLACE FUNCTION public.enviar_cobranca_pallet(_financeiros uuid[], _data date, _obs text, _carrada numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE cid uuid; v_descarga numeric; v_carrada numeric; v_extras jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  IF coalesce(_carrada,0) < 0 THEN RAISE EXCEPTION 'Informe um valor válido para a carrada'; END IF;
  cid := public.enviar_cobranca(_financeiros, _data, _obs);
  SELECT coalesce(sum(p.descarga),0) INTO v_descarga FROM financeiro fi JOIN frete_pallets p ON p.nota_id=fi.nota_fiscal_id WHERE fi.id = ANY(_financeiros);
  v_carrada := round(coalesce(_carrada,0), 2);
  IF v_descarga > 0 THEN v_extras := v_extras || jsonb_build_array(jsonb_build_object('descricao','Descarga no cliente','valor',v_descarga)); END IF;
  IF v_carrada > 0 THEN v_extras := v_extras || jsonb_build_array(jsonb_build_object('descricao','Frete indústria → depósito','valor',v_carrada)); END IF;
  IF v_descarga + v_carrada > 0 THEN
    UPDATE cobrancas c SET extras = v_extras, valor_total = c.valor_total + v_descarga + v_carrada WHERE c.id = cid;
    INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cid,'extras',format('Valores extras da cobrança: descarga no cliente %s, frete indústria → depósito %s', v_descarga, v_carrada),auth.uid());
  END IF;
  RETURN cid;
END $function$;