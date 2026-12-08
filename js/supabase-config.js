// Cấu hình Supabase chạy trên trình duyệt.
// Publishable key là khóa public; không đặt secret/service_role key ở frontend.
const SUPABASE_URL = "https://pemantoxjsfscywevrne.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_IRvBGlFBwG4je2c6R7XbSQ_Ao25H-cO";

if (!window.supabase || typeof window.supabase.createClient !== "function") {
  throw new Error("Supabase JS SDK chưa được nạp. Hãy nạp CDN trước supabase-config.js.");
}

window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
