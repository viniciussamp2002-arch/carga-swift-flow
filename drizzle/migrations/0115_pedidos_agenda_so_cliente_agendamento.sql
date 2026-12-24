CREATE OR REPLACE FUNCTION public.tg_pedido_agenda_cliente() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.agenda_data IS NOT NULL AND OLD.agenda_data IS NULL AND NEW.status<>'cancelado' AND NOT EXISTS(
    SELECT 1 FROM clientes_agendamento c WHERE c.ativo AND c.necessita_agendamento
      AND regexp_replace(c.cnpj,'\D','','g')=regexp_replace(coalesce(NEW.cnpj,''),'\D','','g') AND regexp_replace(c.cnpj,'\D','','g')<>''
  ) THEN RAISE EXCEPTION 'O pedido % não é de um cliente cadastrado como agendamento', NEW.numero_pedido; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_pedido_agenda_cliente() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER pedido_a_agenda_cliente BEFORE UPDATE OF agenda_data ON public.pedidos_fornecedor FOR EACH ROW EXECUTE FUNCTION public.tg_pedido_agenda_cliente();