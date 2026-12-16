// Datos del proyecto Supabase de ADMINISTRACIÓN (no el de vendedores).
// Supabase > Project Settings > API: copiar "Project URL" y la clave "anon public".
// La clave anon es pública por diseño: lo que protege los datos es el login y las reglas (RLS).
window.APP_CONFIG = {
  SUPABASE_URL: 'https://udyvedlkmrtjymgtgjvm.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVkeXZlZGxrbXJ0anltZ3RnanZtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0MjQxNzksImV4cCI6MjExMzAwMDE3OX0.3w5ckcLKwE44dC1WwUalyGPB3gbRSpyQGDq_ELXRRhE',
  // El login es con usuario y contraseña. Por dentro, Supabase usa usuario@DOMINIO_USUARIOS.
  DOMINIO_USUARIOS: 'admin.fitnut.local',
  // Usuario de la app -> mail con el que está creado en Supabase
  USUARIOS: {
    administracion: 'fitnutsas@gmail.com',
    pasanteadm: 'fitnutsas.ad@gmail.com'
  }
};
