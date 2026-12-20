ALTER TABLE public.profiles ADD COLUMN tema text;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_tema_check CHECK (tema IS NULL OR tema IN ('classico','executive','executive_dark'));
COMMENT ON COLUMN public.profiles.tema IS 'Aparência escolhida pelo usuário; NULL = padrão (executive).';