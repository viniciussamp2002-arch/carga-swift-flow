ALTER TABLE public.pedidos_fornecedor
  ADD COLUMN agenda_cliente text,
  ADD COLUMN agenda_data date,
  ADD COLUMN agenda_obs text NOT NULL DEFAULT '',
  ADD COLUMN agenda_em timestamptz,
  ADD COLUMN agenda_por_nome text,
  ADD COLUMN planejamento_id uuid REFERENCES public.planejamentos(id) ON DELETE SET NULL,
  ADD COLUMN carga_id uuid REFERENCES public.cargas(id) ON DELETE SET NULL;

CREATE INDEX pedidos_fornecedor_planejamento_idx ON public.pedidos_fornecedor(planejamento_id) WHERE planejamento_id IS NOT NULL;
CREATE INDEX pedidos_fornecedor_carga_idx ON public.pedidos_fornecedor(carga_id) WHERE carga_id IS NOT NULL;
CREATE INDEX pedidos_fornecedor_agenda_idx ON public.pedidos_fornecedor(agenda_data) WHERE agenda_data IS NOT NULL;

-- Guard for the pre-billing reservations of a pedido (schedule, plan, load).
CREATE OR REPLACE FUNCTION public.tg_pedido_reserva() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _nome text;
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
    IF NEW.status='faturado' THEN RAISE EXCEPTION 'Pedido % já foi faturado: planeje a nota fiscal', NEW.numero_pedido; END IF;
    IF NOT EXISTS(SELECT 1 FROM planejamentos p WHERE p.id=NEW.planejamento_id AND p.status='ativo') THEN RAISE EXCEPTION 'Planejamento não está ativo'; END IF;
  END IF;
  IF NEW.carga_id IS NOT NULL AND NEW.carga_id IS DISTINCT FROM OLD.carga_id THEN
    IF NEW.status='faturado' THEN RAISE EXCEPTION 'Pedido % já foi faturado: adicione a nota fiscal à carga', NEW.numero_pedido; END IF;
    IF NOT EXISTS(SELECT 1 FROM cargas c WHERE c.id=NEW.carga_id AND c.situacao='ativa' AND c.status IN ('separacao','carregamento')) THEN RAISE EXCEPTION 'A carga não está em separação ou carregamento'; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_pedido_reserva() FROM PUBLIC, anon, authenticated;
-- Runs before pedido_guard (alphabetical order), so the audit diff sees the final values.
CREATE TRIGGER pedido_a_reserva BEFORE INSERT OR UPDATE ON public.pedidos_fornecedor FOR EACH ROW EXECUTE FUNCTION public.tg_pedido_reserva();

-- A billed note takes the place its pedido was holding: schedule date, plan or open load.
CREATE OR REPLACE FUNCTION private.pedido_herdar_nota(_nota uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n notas_fiscais; p record;
BEGIN
  SELECT * INTO n FROM notas_fiscais WHERE id=_nota;
  IF NOT FOUND OR NOT n.recebida THEN RETURN; END IF;
  -- schedule
  SELECT pf.id, pf.numero_pedido, pf.agenda_data, pf.agenda_obs INTO p FROM pedido_notas pn JOIN pedidos_fornecedor pf ON pf.id=pn.pedido_id
   WHERE pn.nota_id=_nota AND pf.agenda_data IS NOT NULL ORDER BY pf.agenda_data LIMIT 1;
  IF FOUND THEN
    BEGIN
      INSERT INTO agendamentos(nota_id) VALUES(_nota) ON CONFLICT (nota_id) DO NOTHING;
      UPDATE notas_fiscais SET agendamento=true WHERE id=_nota AND NOT coalesce(agendamento,false);
      UPDATE agendamentos SET data_agendada=p.agenda_data, solicitado=true, agendado=true,
             observacoes=coalesce(nullif(btrim(coalesce(observacoes,'')),''), nullif(p.agenda_obs,''))
       WHERE nota_id=_nota AND data_agendada IS NULL AND NOT agendado;
      IF FOUND THEN INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
        VALUES('agendamento',_nota,'edicao',format('NF %s — agendamento de %s herdado do pedido %s', n.numero, to_char(p.agenda_data,'DD/MM/YYYY'), p.numero_pedido),auth.uid()); END IF;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('pedido',p.id,'edicao',format('NF %s não herdou o agendamento do pedido: %s', n.numero, SQLERRM),auth.uid());
    END;
  END IF;
  SELECT * INTO n FROM notas_fiscais WHERE id=_nota;
  IF n.status::text<>'disponivel' OR n.carga_id IS NOT NULL OR n.planejamento_id IS NOT NULL THEN RETURN; END IF;
  -- open load first, otherwise active plan
  SELECT pf.id, pf.numero_pedido, pf.carga_id, c.numero cnum INTO p FROM pedido_notas pn JOIN pedidos_fornecedor pf ON pf.id=pn.pedido_id JOIN cargas c ON c.id=pf.carga_id
   WHERE pn.nota_id=_nota AND c.situacao='ativa' AND c.status IN ('separacao','carregamento') LIMIT 1;
  IF FOUND THEN
    BEGIN
      UPDATE notas_fiscais SET carga_id=p.carga_id, status='separacao' WHERE id=_nota AND carga_id IS NULL;
      INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES
        ('nota',_nota,'vinculo_carga',format('Nota vinculada à carga #%s (pedido %s faturado)', p.cnum, p.numero_pedido),auth.uid()),
        ('carga',p.carga_id,'criada',format('NF %s entrou no lugar do pedido %s', n.numero, p.numero_pedido),auth.uid());
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('pedido',p.id,'edicao',format('NF %s não entrou na carga #%s: %s', n.numero, p.cnum, SQLERRM),auth.uid());
    END;
    RETURN;
  END IF;
  SELECT pf.id, pf.numero_pedido, pf.planejamento_id, pl.numero pnum INTO p FROM pedido_notas pn JOIN pedidos_fornecedor pf ON pf.id=pn.pedido_id JOIN planejamentos pl ON pl.id=pf.planejamento_id
   WHERE pn.nota_id=_nota AND pl.status='ativo' LIMIT 1;
  IF FOUND THEN
    BEGIN
      UPDATE notas_fiscais SET planejamento_id=p.planejamento_id WHERE id=_nota AND planejamento_id IS NULL AND carga_id IS NULL;
      UPDATE planejamentos SET updated_at=now() WHERE id=p.planejamento_id;
      INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
        VALUES('planejamento',p.planejamento_id,'notas',format('NF %s entrou no lugar do pedido %s', n.numero, p.numero_pedido),auth.uid());
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('pedido',p.id,'edicao',format('NF %s não entrou no planejamento %s: %s', n.numero, p.pnum, SQLERRM),auth.uid());
    END;
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.pedido_herdar_nota(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_pedido_nota_herdar() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_TABLE_NAME='pedido_notas' THEN PERFORM private.pedido_herdar_nota(NEW.nota_id);
  ELSIF NEW.recebida AND NOT OLD.recebida AND EXISTS(SELECT 1 FROM pedido_notas pn WHERE pn.nota_id=NEW.id) THEN PERFORM private.pedido_herdar_nota(NEW.id);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.tg_pedido_nota_herdar() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER pedido_nota_herdar AFTER INSERT ON public.pedido_notas FOR EACH ROW EXECUTE FUNCTION public.tg_pedido_nota_herdar();
-- Fires after nota_agendamento_aiu (alphabetical order).
CREATE TRIGGER nota_pedido_herdar AFTER UPDATE OF recebida ON public.notas_fiscais FOR EACH ROW EXECUTE FUNCTION public.tg_pedido_nota_herdar();

-- Pedidos attached to a plan follow it: into the load it becomes, into the plan it is merged with, or free when it is deleted.
CREATE OR REPLACE FUNCTION public.tg_planejamento_pedidos() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE dest uuid;
BEGIN
  IF NEW.status=OLD.status OR NEW.status='ativo' THEN RETURN NULL; END IF;
  IF NEW.status='convertido' AND NEW.carga_id IS NOT NULL THEN
    UPDATE pedidos_fornecedor SET carga_id=NEW.carga_id, planejamento_id=NULL WHERE planejamento_id=NEW.id;
  ELSE
    IF NEW.composicao->>'motivo'='juntado' AND coalesce(NEW.composicao->>'destino_id','') ~ '^[0-9a-fA-F-]{36}$' THEN dest:=(NEW.composicao->>'destino_id')::uuid; END IF;
    UPDATE pedidos_fornecedor SET planejamento_id=dest WHERE planejamento_id=NEW.id;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.tg_planejamento_pedidos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER planejamento_pedidos AFTER UPDATE OF status ON public.planejamentos FOR EACH ROW EXECUTE FUNCTION public.tg_planejamento_pedidos();