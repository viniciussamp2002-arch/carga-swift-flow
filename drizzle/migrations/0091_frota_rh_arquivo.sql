CREATE FUNCTION private.is_admin(_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT EXISTS(SELECT 1 FROM user_roles r JOIN profiles p ON p.id=r.user_id WHERE r.user_id=_uid AND r.role='administrador' AND p.status_acesso='ativo') $$;
REVOKE ALL ON FUNCTION private.is_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin(uuid) TO authenticated, service_role;

-- ===== Controle de Frota =====
CREATE TABLE public.frota_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (btrim(tipo) <> ''),
  titulo text NOT NULL DEFAULT '',
  numero text NOT NULL DEFAULT '',
  orgao text NOT NULL DEFAULT '',
  emissao date,
  validade date,
  observacoes text NOT NULL DEFAULT '',
  arquivo_path text,
  arquivo_nome text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX frota_documentos_veiculo_idx ON public.frota_documentos (veiculo_id, tipo);
CREATE INDEX frota_documentos_validade_idx ON public.frota_documentos (validade) WHERE validade IS NOT NULL;

CREATE TABLE public.frota_pneus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_fogo text NOT NULL CHECK (btrim(numero_fogo) <> ''),
  marca text NOT NULL DEFAULT '',
  modelo text NOT NULL DEFAULT '',
  medida text NOT NULL DEFAULT '',
  dot text NOT NULL DEFAULT '',
  data_compra date,
  valor numeric(12,2) CHECK (valor IS NULL OR valor >= 0),
  fornecedor text NOT NULL DEFAULT '',
  nota_fiscal text NOT NULL DEFAULT '',
  situacao text NOT NULL DEFAULT 'estoque' CHECK (situacao IN ('estoque','em_uso','recapagem','descartado')),
  veiculo_id uuid REFERENCES public.veiculos(id) ON DELETE RESTRICT,
  posicao text,
  km_instalacao numeric,
  sulco_mm numeric CHECK (sulco_mm IS NULL OR sulco_mm >= 0),
  recapagens integer NOT NULL DEFAULT 0,
  observacoes text NOT NULL DEFAULT '',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX frota_pneus_fogo_uq ON public.frota_pneus (upper(btrim(numero_fogo)));
CREATE INDEX frota_pneus_veiculo_idx ON public.frota_pneus (veiculo_id);

CREATE TABLE public.frota_pneu_movimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pneu_id uuid NOT NULL REFERENCES public.frota_pneus(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (tipo IN ('instalacao','remocao','recapagem','retorno_recapagem','descarte')),
  veiculo_id uuid REFERENCES public.veiculos(id) ON DELETE RESTRICT,
  posicao text,
  data date NOT NULL DEFAULT CURRENT_DATE,
  km numeric,
  sulco_mm numeric CHECK (sulco_mm IS NULL OR sulco_mm >= 0),
  valor numeric(12,2) CHECK (valor IS NULL OR valor >= 0),
  observacoes text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX frota_pneu_movimentos_pneu_idx ON public.frota_pneu_movimentos (pneu_id, created_at DESC);
CREATE INDEX frota_pneu_movimentos_veiculo_idx ON public.frota_pneu_movimentos (veiculo_id);

CREATE TABLE public.frota_manutencoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE RESTRICT,
  data date NOT NULL DEFAULT CURRENT_DATE,
  tipo text NOT NULL CHECK (btrim(tipo) <> ''),
  descricao text NOT NULL CHECK (btrim(descricao) <> ''),
  fornecedor text NOT NULL DEFAULT '',
  nota_fiscal text NOT NULL DEFAULT '',
  km numeric,
  valor numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  proxima_data date,
  proxima_km numeric,
  observacoes text NOT NULL DEFAULT '',
  arquivo_path text,
  arquivo_nome text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX frota_manutencoes_veiculo_idx ON public.frota_manutencoes (veiculo_id, data DESC);

-- ===== RH / Administrativo =====
CREATE TABLE public.empresa_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (btrim(tipo) <> ''),
  titulo text NOT NULL DEFAULT '',
  numero text NOT NULL DEFAULT '',
  orgao text NOT NULL DEFAULT '',
  emissao date,
  validade date,
  observacoes text NOT NULL DEFAULT '',
  arquivo_path text,
  arquivo_nome text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.funcionarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  cpf text NOT NULL DEFAULT '',
  rg text NOT NULL DEFAULT '',
  data_nascimento date,
  telefone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  endereco text NOT NULL DEFAULT '',
  cargo text NOT NULL DEFAULT '',
  setor text NOT NULL DEFAULT '',
  vinculo text NOT NULL DEFAULT 'CLT',
  admissao date,
  demissao date,
  ativo boolean NOT NULL DEFAULT true,
  salario numeric(12,2) CHECK (salario IS NULL OR salario >= 0),
  salario_tipo text NOT NULL DEFAULT 'mensal',
  salario_detalhes text NOT NULL DEFAULT '',
  beneficios text NOT NULL DEFAULT '',
  dia_pagamento integer CHECK (dia_pagamento IS NULL OR dia_pagamento BETWEEN 1 AND 31),
  pix text NOT NULL DEFAULT '',
  cnh text NOT NULL DEFAULT '',
  cnh_categoria text NOT NULL DEFAULT '',
  cnh_validade date,
  aso_tipo text NOT NULL DEFAULT '',
  aso_data date,
  aso_validade date,
  ferias_limite date,
  observacoes text NOT NULL DEFAULT '',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.funcionario_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funcionario_id uuid NOT NULL REFERENCES public.funcionarios(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (btrim(tipo) <> ''),
  titulo text NOT NULL DEFAULT '',
  numero text NOT NULL DEFAULT '',
  orgao text NOT NULL DEFAULT '',
  emissao date,
  validade date,
  observacoes text NOT NULL DEFAULT '',
  arquivo_path text,
  arquivo_nome text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX funcionario_documentos_func_idx ON public.funcionario_documentos (funcionario_id, tipo);

CREATE TABLE public.funcionario_salarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funcionario_id uuid NOT NULL REFERENCES public.funcionarios(id) ON DELETE CASCADE,
  salario numeric(12,2),
  salario_tipo text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX funcionario_salarios_func_idx ON public.funcionario_salarios (funcionario_id, created_at DESC);

-- ===== Grants =====
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_documentos, public.frota_pneus, public.frota_manutencoes, public.empresa_documentos, public.funcionarios, public.funcionario_documentos TO authenticated;
GRANT SELECT, INSERT ON public.frota_pneu_movimentos TO authenticated;
GRANT SELECT ON public.funcionario_salarios TO authenticated;
GRANT ALL ON public.frota_documentos, public.frota_pneus, public.frota_pneu_movimentos, public.frota_manutencoes, public.empresa_documentos, public.funcionarios, public.funcionario_documentos, public.funcionario_salarios TO service_role;

ALTER TABLE public.frota_documentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frota_pneus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frota_pneu_movimentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frota_manutencoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.empresa_documentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funcionarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funcionario_documentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funcionario_salarios ENABLE ROW LEVEL SECURITY;

CREATE POLICY frota_documentos_office ON public.frota_documentos FOR ALL TO authenticated
  USING ((SELECT private.can_write((SELECT auth.uid())))) WITH CHECK ((SELECT private.can_write((SELECT auth.uid()))));
CREATE POLICY frota_pneus_office ON public.frota_pneus FOR ALL TO authenticated
  USING ((SELECT private.can_write((SELECT auth.uid())))) WITH CHECK ((SELECT private.can_write((SELECT auth.uid()))));
CREATE POLICY frota_manutencoes_office ON public.frota_manutencoes FOR ALL TO authenticated
  USING ((SELECT private.can_write((SELECT auth.uid())))) WITH CHECK ((SELECT private.can_write((SELECT auth.uid()))));
CREATE POLICY frota_pneu_movimentos_read ON public.frota_pneu_movimentos FOR SELECT TO authenticated
  USING ((SELECT private.can_write((SELECT auth.uid()))));
CREATE POLICY frota_pneu_movimentos_insert ON public.frota_pneu_movimentos FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.can_write((SELECT auth.uid()))));

CREATE POLICY empresa_documentos_admin ON public.empresa_documentos FOR ALL TO authenticated
  USING ((SELECT private.is_admin((SELECT auth.uid())))) WITH CHECK ((SELECT private.is_admin((SELECT auth.uid()))));
CREATE POLICY funcionarios_admin ON public.funcionarios FOR ALL TO authenticated
  USING ((SELECT private.is_admin((SELECT auth.uid())))) WITH CHECK ((SELECT private.is_admin((SELECT auth.uid()))));
CREATE POLICY funcionario_documentos_admin ON public.funcionario_documentos FOR ALL TO authenticated
  USING ((SELECT private.is_admin((SELECT auth.uid())))) WITH CHECK ((SELECT private.is_admin((SELECT auth.uid()))));
CREATE POLICY funcionario_salarios_admin ON public.funcionario_salarios FOR SELECT TO authenticated
  USING ((SELECT private.is_admin((SELECT auth.uid()))));

-- ===== Triggers =====
CREATE TRIGGER frota_documentos_updated BEFORE UPDATE ON public.frota_documentos FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER frota_pneus_updated BEFORE UPDATE ON public.frota_pneus FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER frota_manutencoes_updated BEFORE UPDATE ON public.frota_manutencoes FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER empresa_documentos_updated BEFORE UPDATE ON public.empresa_documentos FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER funcionarios_updated BEFORE UPDATE ON public.funcionarios FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER funcionario_documentos_updated BEFORE UPDATE ON public.funcionario_documentos FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- A tire's place (situation, vehicle, position) changes only through a movement, so the history always explains it.
CREATE FUNCTION public.tg_frota_pneu_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.situacao := 'estoque'; NEW.veiculo_id := NULL; NEW.posicao := NULL; NEW.km_instalacao := NULL; NEW.recapagens := 0;
    RETURN NEW;
  END IF;
  IF coalesce(current_setting('transmerida.pneu_movimento', true), '') <> '1'
     AND (NEW.situacao IS DISTINCT FROM OLD.situacao OR NEW.veiculo_id IS DISTINCT FROM OLD.veiculo_id
          OR NEW.posicao IS DISTINCT FROM OLD.posicao OR NEW.recapagens IS DISTINCT FROM OLD.recapagens) THEN
    RAISE EXCEPTION 'A situação e a posição do pneu só mudam por uma movimentação';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER frota_pneu_guard BEFORE INSERT OR UPDATE ON public.frota_pneus FOR EACH ROW EXECUTE FUNCTION public.tg_frota_pneu_guard();

CREATE FUNCTION public.tg_frota_pneu_movimento() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.frota_pneus%ROWTYPE;
BEGIN
  IF NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão para movimentar pneus'; END IF;
  SELECT * INTO p FROM public.frota_pneus WHERE id = NEW.pneu_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pneu não encontrado'; END IF;
  IF p.situacao = 'descartado' THEN RAISE EXCEPTION 'Pneu descartado não pode ser movimentado'; END IF;
  NEW.created_by := auth.uid();
  NEW.created_at := now();
  NEW.posicao := nullif(btrim(coalesce(NEW.posicao, '')), '');
  PERFORM set_config('transmerida.pneu_movimento', '1', true);
  IF NEW.tipo = 'instalacao' THEN
    IF p.situacao <> 'estoque' THEN RAISE EXCEPTION 'Só um pneu em estoque pode ser instalado; registre antes a remoção ou o retorno da recapagem'; END IF;
    IF NEW.veiculo_id IS NULL OR NEW.posicao IS NULL THEN RAISE EXCEPTION 'Informe o veículo e a posição da instalação'; END IF;
    IF EXISTS (SELECT 1 FROM public.frota_pneus o WHERE o.veiculo_id = NEW.veiculo_id AND o.posicao = NEW.posicao AND o.situacao = 'em_uso' AND o.id <> p.id) THEN
      RAISE EXCEPTION 'Já existe um pneu nessa posição do veículo; registre a remoção dele antes';
    END IF;
    UPDATE public.frota_pneus SET situacao = 'em_uso', veiculo_id = NEW.veiculo_id, posicao = NEW.posicao, km_instalacao = NEW.km,
      sulco_mm = coalesce(NEW.sulco_mm, sulco_mm) WHERE id = p.id;
  ELSE
    IF NEW.tipo = 'remocao' AND p.situacao <> 'em_uso' THEN RAISE EXCEPTION 'Só um pneu em uso pode ser removido'; END IF;
    IF NEW.tipo = 'retorno_recapagem' AND p.situacao <> 'recapagem' THEN RAISE EXCEPTION 'O pneu não está em recapagem'; END IF;
    IF NEW.tipo = 'recapagem' AND p.situacao = 'recapagem' THEN RAISE EXCEPTION 'O pneu já está em recapagem'; END IF;
    -- Keep where the tire came from in the history line.
    NEW.veiculo_id := p.veiculo_id; NEW.posicao := p.posicao;
    UPDATE public.frota_pneus SET
      situacao = CASE NEW.tipo WHEN 'remocao' THEN 'estoque' WHEN 'retorno_recapagem' THEN 'estoque' WHEN 'recapagem' THEN 'recapagem' ELSE 'descartado' END,
      recapagens = recapagens + CASE WHEN NEW.tipo = 'retorno_recapagem' THEN 1 ELSE 0 END,
      veiculo_id = NULL, posicao = NULL, km_instalacao = NULL, sulco_mm = coalesce(NEW.sulco_mm, sulco_mm) WHERE id = p.id;
  END IF;
  PERFORM set_config('transmerida.pneu_movimento', '', true);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_frota_pneu_movimento() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER frota_pneu_movimento BEFORE INSERT ON public.frota_pneu_movimentos FOR EACH ROW EXECUTE FUNCTION public.tg_frota_pneu_movimento();

-- Salary changes are kept automatically; the browser cannot write this history.
CREATE FUNCTION public.tg_funcionario_salario() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.salario IS DISTINCT FROM OLD.salario OR NEW.salario_tipo IS DISTINCT FROM OLD.salario_tipo THEN
    IF NEW.salario IS NOT NULL OR TG_OP = 'UPDATE' THEN
      INSERT INTO public.funcionario_salarios (funcionario_id, salario, salario_tipo, created_by) VALUES (NEW.id, NEW.salario, NEW.salario_tipo, auth.uid());
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_funcionario_salario() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER funcionario_salario AFTER INSERT OR UPDATE ON public.funcionarios FOR EACH ROW EXECUTE FUNCTION public.tg_funcionario_salario();

-- ===== Arquivos (bucket privado "arquivo": frota/... e rh/...) =====
CREATE POLICY arquivo_read ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'arquivo' AND (((storage.foldername(name))[1] = 'frota' AND private.can_write(auth.uid())) OR ((storage.foldername(name))[1] = 'rh' AND private.is_admin(auth.uid()))));
CREATE POLICY arquivo_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'arquivo' AND (((storage.foldername(name))[1] = 'frota' AND private.can_write(auth.uid())) OR ((storage.foldername(name))[1] = 'rh' AND private.is_admin(auth.uid()))));
CREATE POLICY arquivo_delete ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'arquivo' AND (((storage.foldername(name))[1] = 'frota' AND private.can_write(auth.uid())) OR ((storage.foldername(name))[1] = 'rh' AND private.is_admin(auth.uid()))));
