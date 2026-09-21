// Configuración pública del cliente de Supabase.
// La clave `anon` está diseñada para utilizarse en el navegador; la seguridad
// real depende de las políticas RLS incluidas en supabase-schema.sql.
export const cloudConfig = {
  supabaseUrl: 'https://lyoiligxbxwbjxllepwj.supabase.co',
  supabaseAnonKey: 'sb_publishable_hHvRIWTjNW76cZpouXjqvQ_9hpUuTJY',
  siteUrl: 'https://pulsostudy.github.io/'
};

export const cloudEnabled = Boolean(
  cloudConfig.supabaseUrl?.startsWith('https://') &&
  cloudConfig.supabaseAnonKey?.length > 40
);
