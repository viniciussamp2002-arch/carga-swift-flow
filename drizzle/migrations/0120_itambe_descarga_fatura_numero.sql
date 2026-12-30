ALTER TABLE public.recibos_descarga_cliente
  ADD COLUMN IF NOT EXISTS fatura_numero text NOT NULL DEFAULT '';

DROP FUNCTION IF EXISTS public.atualizar_recibo_descarga_cliente(uuid, text, date, text);

CREATE OR REPLACE FUNCTION public.atualizar_recibo_descarga_cliente(_id uuid, _situacao text, _data date DEFAULT NULL, _motivo text DEFAULT '', _fatura text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); r recibos_descarga_cliente; resp text; dt date:=coalesce(_data,(now() AT TIME ZONE 'America/Fortaleza')::date); fat text:=trim(coalesce(_fatura,''));
BEGIN
  IF uid IS NULL OR NOT private.can_finance(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO r FROM recibos_descarga_cliente WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recibo não encontrado'; END IF;
  IF r.cancelado THEN RAISE EXCEPTION 'Recibo cancelado'; END IF;
  IF dt>(now() AT TIME ZONE 'America/Fortaleza')::date THEN RAISE EXCEPTION 'Data não pode ser futura'; END IF;
  SELECT nome INTO resp FROM profiles WHERE id=uid;
  IF _situacao='cancelado' THEN
    IF trim(coalesce(_motivo,''))='' THEN RAISE EXCEPTION 'Informe o motivo do cancelamento'; END IF;
    UPDATE recibos_descarga_cliente SET cancelado=true,cancelado_motivo=trim(_motivo),updated_at=now() WHERE id=_id;
  ELSIF _situacao IN ('nao_cobrado','cobrado','recebido') THEN
    IF _situacao='cobrado' AND fat='' THEN RAISE EXCEPTION 'Informe o número da fatura'; END IF;
    IF r.situacao=_situacao AND _situacao<>'cobrado' THEN RETURN; END IF;
    UPDATE recibos_descarga_cliente SET situacao=_situacao,
      cobrado_em=CASE WHEN _situacao='nao_cobrado' THEN NULL WHEN _situacao='cobrado' THEN dt ELSE coalesce(cobrado_em,dt) END,
      recebido_em=CASE WHEN _situacao='recebido' THEN dt ELSE NULL END,
      fatura_numero=CASE WHEN _situacao='cobrado' THEN fat WHEN _situacao='nao_cobrado' THEN '' ELSE fatura_numero END,
      updated_at=now() WHERE id=_id;
  ELSE RAISE EXCEPTION 'Situação inválida'; END IF;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
  VALUES('recibo_descarga_cliente',_id,'situacao',concat('Recibo nº ',r.numero,': ',r.situacao,' → ',_situacao,' em ',to_char(dt,'DD/MM/YYYY'),CASE WHEN trim(coalesce(_motivo,''))<>'' THEN '; '||trim(_motivo) END,CASE WHEN fat<>'' THEN '; fatura '||fat END,'; por ',coalesce(resp,'usuário')),uid);
END $$;

REVOKE EXECUTE ON FUNCTION public.atualizar_recibo_descarga_cliente(uuid,text,date,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.atualizar_recibo_descarga_cliente(uuid,text,date,text,text) TO authenticated, service_role;