ALTER TABLE public.clientes_agendamento ADD COLUMN cor text;
ALTER TABLE public.clientes_agendamento ADD CONSTRAINT clientes_agendamento_cor_check CHECK (cor IS NULL OR cor IN ('cinza', 'laranja', 'azul'));
COMMENT ON COLUMN public.clientes_agendamento.cor IS 'Cor de destaque da linha do cliente em Agendamentos (apresentacao apenas)';