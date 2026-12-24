CREATE OR REPLACE FUNCTION public.tg_pedido_reserva() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _nome text; seguindo boolean := coalesce(current_setting('app.pedido_seguindo', true),'')='1';
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.agenda_cliente:=NULL; NEW.agenda_data:=NULL; NEW.agenda_obs:=''; NEW.agenda_em:=NULL; NEW.agenda_por_nome:=NULL; NEW.planejamento_id:=NULL; NEW.carga_id:=NULL;
    RETURN NEW;
  END IF;
  IF NEW.status='cancelado' THEN
    NEW.agenda_cliente:=NULL; NEW.agenda_data:=NULL; NEW.agenda_em:=NULL; NEW.agenda_por_nome:=NULL; NEW.planejamento_id:=NULL; NEW.carga_id:=NULL;
    RETURN NEW;
  END IF;
  NEW.agenda_obs:=btrim(coalesce(NEW.agenda_obs,''));
  IF NEW.agenda_data IS NULL THEN
    NEW.agenda_cliente:=NULL; NEW.agenda_em:=NULL; NEW.agenda_por_nome:=NULL;
  ELSIF NEW.agenda_data IS DISTINCT FROM OLD.agenda_data OR NEW.agenda_cliente IS DISTINCT FROM OLD.agenda_cliente THEN
    NEW.agenda_cliente:=btrim(coalesce(NEW.agenda_cliente,''));
    IF NEW.agenda_cliente='' THEN RAISE EXCEPTION 'Informe o cliente do agendamento'; END IF;
    IF OLD.agenda_data IS NULL AND NEW.status='faturado' THEN RAISE EXCEPTION 'Pedido % já foi faturado: agende pela nota fiscal', NEW.numero_pedido; END IF;
    IF OLD.agenda_data IS NULL THEN
      SELECT coalesce(nullif(pr.nome,''),pr.email) INTO _nome FROM profiles pr WHERE pr.id=auth.uid();
      NEW.agenda_em:=now(); NEW.agenda_por_nome:=_nome;
    END IF;
  END IF;
  IF NEW.planejamento_id IS NOT NULL AND NEW.carga_id IS NOT NULL THEN RAISE EXCEPTION 'O pedido % fica em um planejamento ou em uma carga, nunca nos dois', NEW.numero_pedido; END IF;
  IF NEW.planejamento_id IS NOT NULL AND NEW.planejamento_id IS DISTINCT FROM OLD.planejamento_id THEN
    IF NEW.status='faturado' AND NOT seguindo THEN RAISE EXCEPTION 'Pedido % já foi faturado: planeje a nota fiscal', NEW.numero_pedido; END IF;
    IF NOT EXISTS(SELECT 1 FROM planejamentos p WHERE p.id=NEW.planejamento_id AND p.status='ativo') THEN RAISE EXCEPTION 'Planejamento não está ativo'; END IF;
  END IF;
  IF NEW.carga_id IS NOT NULL AND NEW.carga_id IS DISTINCT FROM OLD.carga_id THEN
    IF NEW.status='faturado' AND NOT seguindo THEN RAISE EXCEPTION 'Pedido % já foi faturado: adicione a nota fiscal à carga', NEW.numero_pedido; END IF;
    IF NOT EXISTS(SELECT 1 FROM cargas c WHERE c.id=NEW.carga_id AND c.situacao='ativa' AND c.status IN ('separacao','carregamento')) THEN RAISE EXCEPTION 'A carga não está em separação ou carregamento'; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.tg_planejamento_pedidos() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE dest uuid;
BEGIN
  IF NEW.status=OLD.status OR NEW.status='ativo' THEN RETURN NULL; END IF;
  -- A billed pedido still pointing at the plan follows it too; only direct attachment of billed pedidos is refused.
  PERFORM set_config('app.pedido_seguindo','1',true);
  IF NEW.status='convertido' AND NEW.carga_id IS NOT NULL THEN
    UPDATE pedidos_fornecedor SET carga_id=NEW.carga_id, planejamento_id=NULL WHERE planejamento_id=NEW.id;
  ELSE
    IF NEW.composicao->>'motivo'='juntado' AND coalesce(NEW.composicao->>'destino_id','') ~ '^[0-9a-fA-F-]{36}$' THEN dest:=(NEW.composicao->>'destino_id')::uuid; END IF;
    UPDATE pedidos_fornecedor SET planejamento_id=dest WHERE planejamento_id=NEW.id;
  END IF;
  PERFORM set_config('app.pedido_seguindo','',true);
  RETURN NULL;
END $$;
