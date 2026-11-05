export const CATEGORIES = [
  { id: 'all', label: 'Colección (Guardados)', color: 'from-blue-500 to-indigo-500', count: 0 },
  { id: 'Noticias', label: 'Noticias & Actualidad', color: 'from-cyan-500 to-blue-500', count: 0 },
  { id: 'Deportes', label: 'Deportes (MTB, F1, Fútbol)', color: 'from-emerald-500 to-teal-500', count: 0 },
  { id: 'Laboratorio (Pastelería)', label: 'Laboratorio (Pastelería)', color: 'from-amber-500 to-orange-500', count: 0 },
  { id: 'Bóveda Oscura', label: 'Bóveda Oscura', color: 'from-rose-500 to-purple-600', isSensitive: true, count: 0 },
];

export const MOCK_FEED = [
  {
    id: 'e4a2c589-94bc-4886-9a29-23211516e001',
    title: 'Nueva Trek Fuel EX 2026: Geometría variable, caja de pedalier T47 y suspensión inteligente',
    url_origen: 'https://moredirt.com/reviews/trek-fuel-ex-2026',
    image_url: 'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?auto=format&fit=crop&w=1200&q=80',
    category: 'Ciclismo MTB',
    tags: ['MTB', 'Enduro', 'Trek', 'Suspensiones'],
    created_at: new Date(Date.now() - 1000 * 60 * 45).toISOString(), // 45 min ago
    source_name: 'Singletrack World',
    aspect: 'video', // 16:9
  },
  {
    id: 'e4a2c589-94bc-4886-9a29-23211516e002',
    title: 'Arquitectura de Inferencia Local: Comparativa de Latencia entre DeepSeek V3 y LLaMA 3.3 en Apple Silicon',
    url_origen: 'https://towardsdatascience.com/local-inference-deepseek-vs-llama',
    image_url: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80',
    category: 'Tecnología',
    tags: ['IA', 'Hardware', 'Apple Silicon', 'LLM'],
    created_at: new Date(Date.now() - 1000 * 60 * 120).toISOString(), // 2 hours ago
    source_name: 'Hacker News Scraper',
    aspect: 'square',
  },
  {
    id: 'e4a2c589-94bc-4886-9a29-23211516e003',
    title: 'Ganache Aireada al 70% Guanaja: Emulsión inversa en frío y control de cristalización Beta V',
    url_origen: 'https://so-good-magazine.com/lab/inverted-ganache-masterclass',
    image_url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=1200&q=80',
    category: 'Laboratorio (Pastelería)',
    tags: ['Pastelería', 'Chocolate', 'Química Culinaria', 'Gourmet'],
    created_at: new Date(Date.now() - 1000 * 60 * 240).toISOString(), // 4 hours ago
    source_name: 'Le Cordon Bleu Dispatch',
    aspect: 'tall',
  },
  {
    id: 'e4a2c589-94bc-4886-9a29-23211516e004',
    title: 'Colección Privada #09: Archivos Visuales Cyber-Noir & Fotografía Estética RAW (Tokyo Session)',
    url_origen: 'https://vault.sentinel-internal.local/archive/09-tokyo-noir',
    image_url: 'https://images.unsplash.com/photo-1508739773434-c26b3d09e071?auto=format&fit=crop&w=1200&q=80',
    category: 'Bóveda Oscura',
    tags: ['Bóveda', 'Restringido', 'Cyberpunk', 'RAW'],
    created_at: new Date(Date.now() - 1000 * 60 * 360).toISOString(), // 6 hours ago
    source_name: 'Dark Vault Scraper Daemon',
    aspect: 'tall',
    isSensitive: true,
  },
  {
    id: 'e4a2c589-94bc-4886-9a29-23211516e005',
    title: 'Telemetría en Copa del Mundo DH: Presión dinámica de cubiertas tubeless vs agarre en roca mojada',
    url_origen: 'https://pinkbike.com/tech/uci-dh-telemetry-tire-pressures',
    image_url: 'https://images.unsplash.com/photo-1511994298241-608e28f14fde?auto=format&fit=crop&w=1200&q=80',
    category: 'Ciclismo MTB',
    tags: ['Downhill', 'Telemetría', 'Tubeless', 'UCI'],
    created_at: new Date(Date.now() - 1000 * 60 * 600).toISOString(), // 10 hours ago
    source_name: 'Pinkbike RSS',
    aspect: 'video',
  },
  {
    id: 'e4a2c589-94bc-4886-9a29-23211516e006',
    title: 'Supabase Vector Engine vs pgvector: Benchmarks de búsqueda semántica con 10 millones de vectores',
    url_origen: 'https://supabase.com/blog/pgvector-10m-benchmark',
    image_url: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=1200&q=80',
    category: 'Tecnología',
    tags: ['Supabase', 'PostgreSQL', 'Vectores', 'BBDD'],
    created_at: new Date(Date.now() - 1000 * 60 * 900).toISOString(), // 15 hours ago
    source_name: 'Dev Community Crawler',
    aspect: 'square',
  },
];

