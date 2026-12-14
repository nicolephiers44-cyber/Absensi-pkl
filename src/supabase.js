import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://difsryiluezbijgvquda.supabase.co";

const supabaseAnonKey =
  "sb_publishable_pwl_qJc2QC4Yqe97co_LNg_NvTiPT7Z";

export const supabase = createClient(
  supabaseUrl,
  supabaseAnonKey
);