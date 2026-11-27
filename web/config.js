// Configuración PÚBLICA. La URL y la anon key de Supabase son públicas por diseño: los datos los protege RLS.
// NUNCA pongas aquí la service_role key (empieza igual pero es otra llave). Mientras sigan los valores
// de ejemplo, la página corre en modo demo con demo-data.json.
window.PANEL_CONFIG = {
  SUPABASE_URL: 'https://TU-PROYECTO.supabase.co',
  SUPABASE_ANON_KEY: 'TU-ANON-KEY-PUBLICA'
};
