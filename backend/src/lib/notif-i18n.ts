// Server-side translations for patient-facing notifications (dose, appointment,
// refill and order-status reminders). Mirrors the client dictionary in
// apps/patient/i18n.js but only for strings the backend generates.
//
//   t('hi', 'dose.title', { drug: 'Metformin' })  → localized string
//
// Each notification is built with the recipient patient's PatientProfile.language
// (an 'en' | 'hi' | 'bn' | 'ta' | 'te' code). Unknown language or missing key
// falls back to English, so a partial translation never sends a blank message.

type Vars = Record<string, string | number>;

const DICT: Record<string, Record<string, string>> = {
  en: {
    'dose.title': '💊 Time for {drug}',
    'dose.body': "{dose} • {time}{meal}. Tap when you've taken it.",
    'dose.take': '✓ Yes, taken',
    'dose.options': "Can't take it ▾",
    'meal.before': 'Before meal', 'meal.after': 'After meal', 'meal.empty': 'Empty stomach', 'meal.bedtime': 'At bedtime',
    'appt.title': '📅 Appointment: {doctor}',
    'appt.title_now': '📅 Appointment now: {doctor}',
    'appt.body': '{specialty}{when} at {time}{location}',
    'refill.title': '🔁 Time to refill {drug}',
    'refill.body_out': "Your {drug} has run out — reorder now so you don't miss a dose.",
    'refill.body_days': 'About {days} {dayWord} of {drug} left — reorder now to stay covered.',
    'order.ready_title': '🛍️ Your order is ready for pickup',
    'order.ready_body': 'Order {id} is ready at {pharmacy}. Collect it and pay at the counter.',
    'order.confirmed_title': '👍 Order confirmed',
    'order.confirmed_body': '{pharmacy} is preparing order {id}.',
    'order.declined_title': 'Order could not be filled',
    'order.declined_body': '{pharmacy} declined order {id}{reason}.',
  },
  hi: {
    'dose.title': '💊 {drug} का समय',
    'dose.body': '{dose} • {time}{meal}. लेने के बाद टैप करें।',
    'dose.take': '✓ हाँ, ले ली',
    'dose.options': 'नहीं ले सकते ▾',
    'meal.before': 'भोजन से पहले', 'meal.after': 'भोजन के बाद', 'meal.empty': 'खाली पेट', 'meal.bedtime': 'सोते समय',
    'appt.title': '📅 अपॉइंटमेंट: {doctor}',
    'appt.title_now': '📅 अभी अपॉइंटमेंट: {doctor}',
    'appt.body': '{specialty}{when}, {time} बजे{location}',
    'refill.title': '🔁 {drug} रीफ़िल करने का समय',
    'refill.body_out': 'आपकी {drug} खत्म हो गई है — कोई खुराक न छूटे, अभी दोबारा ऑर्डर करें।',
    'refill.body_days': '{drug} की लगभग {days} दिन की मात्रा बची है — सुरक्षित रहने के लिए अभी दोबारा ऑर्डर करें।',
    'order.ready_title': '🛍️ आपका ऑर्डर लेने के लिए तैयार है',
    'order.ready_body': 'ऑर्डर {id} {pharmacy} पर तैयार है। इसे लें और काउंटर पर भुगतान करें।',
    'order.confirmed_title': '👍 ऑर्डर की पुष्टि हुई',
    'order.confirmed_body': '{pharmacy} ऑर्डर {id} तैयार कर रहा है।',
    'order.declined_title': 'ऑर्डर पूरा नहीं हो सका',
    'order.declined_body': '{pharmacy} ने ऑर्डर {id} अस्वीकार कर दिया{reason}।',
  },
  bn: {
    'dose.title': '💊 {drug} নেওয়ার সময়',
    'dose.body': '{dose} • {time}{meal}. নেওয়ার পরে ট্যাপ করুন।',
    'dose.take': '✓ হ্যাঁ, নিয়েছি',
    'dose.options': 'নিতে পারছি না ▾',
    'meal.before': 'খাবারের আগে', 'meal.after': 'খাবারের পরে', 'meal.empty': 'খালি পেটে', 'meal.bedtime': 'ঘুমানোর সময়',
    'appt.title': '📅 অ্যাপয়েন্টমেন্ট: {doctor}',
    'appt.title_now': '📅 এখনই অ্যাপয়েন্টমেন্ট: {doctor}',
    'appt.body': '{specialty}{when}, {time}-এ{location}',
    'refill.title': '🔁 {drug} রিফিল করার সময়',
    'refill.body_out': 'আপনার {drug} শেষ হয়ে গেছে — কোনো ডোজ যেন বাদ না যায়, এখনই আবার অর্ডার করুন।',
    'refill.body_days': '{drug}-এর প্রায় {days} দিনের মতো বাকি আছে — নিরাপদ থাকতে এখনই আবার অর্ডার করুন।',
    'order.ready_title': '🛍️ আপনার অর্ডার সংগ্রহের জন্য প্রস্তুত',
    'order.ready_body': 'অর্ডার {id} {pharmacy}-তে প্রস্তুত। এটি সংগ্রহ করুন এবং কাউন্টারে পেমেন্ট করুন।',
    'order.confirmed_title': '👍 অর্ডার নিশ্চিত হয়েছে',
    'order.confirmed_body': '{pharmacy} অর্ডার {id} প্রস্তুত করছে।',
    'order.declined_title': 'অর্ডার সম্পন্ন করা যায়নি',
    'order.declined_body': '{pharmacy} অর্ডার {id} প্রত্যাখ্যান করেছে{reason}।',
  },
  ta: {
    'dose.title': '💊 {drug} நேரம்',
    'dose.body': '{dose} • {time}{meal}. எடுத்த பிறகு தட்டவும்.',
    'dose.take': '✓ ஆம், எடுத்துவிட்டேன்',
    'dose.options': 'எடுக்க முடியவில்லை ▾',
    'meal.before': 'உணவுக்கு முன்', 'meal.after': 'உணவுக்குப் பின்', 'meal.empty': 'வெறும் வயிற்றில்', 'meal.bedtime': 'படுக்கும் நேரம்',
    'appt.title': '📅 சந்திப்பு: {doctor}',
    'appt.title_now': '📅 இப்போது சந்திப்பு: {doctor}',
    'appt.body': '{specialty}{when}, {time}க்கு{location}',
    'refill.title': '🔁 {drug} மறுநிரப்பு நேரம்',
    'refill.body_out': 'உங்கள் {drug} தீர்ந்துவிட்டது — எந்த டோஸையும் தவறவிடாமல் இப்போதே மீண்டும் ஆர்டர் செய்யுங்கள்.',
    'refill.body_days': '{drug} சுமார் {days} நாட்களுக்கு மீதம் — பாதுகாப்பாக இருக்க இப்போதே மீண்டும் ஆர்டர் செய்யுங்கள்.',
    'order.ready_title': '🛍️ உங்கள் ஆர்டர் எடுக்கத் தயார்',
    'order.ready_body': 'ஆர்டர் {id} {pharmacy}-இல் தயார். அதை எடுத்து கவுண்டரில் பணம் செலுத்துங்கள்.',
    'order.confirmed_title': '👍 ஆர்டர் உறுதிசெய்யப்பட்டது',
    'order.confirmed_body': '{pharmacy} ஆர்டர் {id}-ஐ தயார் செய்கிறது.',
    'order.declined_title': 'ஆர்டரை நிறைவேற்ற முடியவில்லை',
    'order.declined_body': '{pharmacy} ஆர்டர் {id}-ஐ மறுத்துவிட்டது{reason}.',
  },
  te: {
    'dose.title': '💊 {drug} సమయం',
    'dose.body': '{dose} • {time}{meal}. తీసుకున్న తర్వాత ట్యాప్ చేయండి.',
    'dose.take': '✓ అవును, తీసుకున్నాను',
    'dose.options': 'తీసుకోలేను ▾',
    'meal.before': 'భోజనానికి ముందు', 'meal.after': 'భోజనం తర్వాత', 'meal.empty': 'ఖాళీ కడుపుతో', 'meal.bedtime': 'నిద్రవేళ',
    'appt.title': '📅 అపాయింట్‌మెంట్: {doctor}',
    'appt.title_now': '📅 ఇప్పుడు అపాయింట్‌మెంట్: {doctor}',
    'appt.body': '{specialty}{when}, {time}కి{location}',
    'refill.title': '🔁 {drug} రీఫిల్ చేసే సమయం',
    'refill.body_out': 'మీ {drug} అయిపోయింది — ఏ డోసూ మిస్ కాకుండా ఇప్పుడే మళ్లీ ఆర్డర్ చేయండి.',
    'refill.body_days': '{drug} సుమారు {days} రోజులకు మిగిలింది — సురక్షితంగా ఉండటానికి ఇప్పుడే మళ్లీ ఆర్డర్ చేయండి.',
    'order.ready_title': '🛍️ మీ ఆర్డర్ తీసుకోవడానికి సిద్ధంగా ఉంది',
    'order.ready_body': 'ఆర్డర్ {id} {pharmacy}లో సిద్ధంగా ఉంది. దాన్ని తీసుకుని కౌంటర్‌లో చెల్లించండి.',
    'order.confirmed_title': '👍 ఆర్డర్ నిర్ధారించబడింది',
    'order.confirmed_body': '{pharmacy} ఆర్డర్ {id}ని సిద్ధం చేస్తోంది.',
    'order.declined_title': 'ఆర్డర్ పూర్తి చేయలేకపోయాం',
    'order.declined_body': '{pharmacy} ఆర్డర్ {id}ని తిరస్కరించింది{reason}.',
  },
};

// Locale used to format appointment dates in each language.
const LOCALE: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', bn: 'bn-IN', ta: 'ta-IN', te: 'te-IN' };

// Map the stored English meal label back to its key, so it can be translated.
const MEAL_KEY: Record<string, string> = {
  'Before meal': 'meal.before', 'After meal': 'meal.after', 'Empty stomach': 'meal.empty', 'At bedtime': 'meal.bedtime',
};

/** Normalize any stored language value ('English', 'hi', null, …) to a known code. */
export function resolveLang(value: string | null | undefined): string {
  const v = String(value || '').toLowerCase();
  return DICT[v] ? v : 'en';
}

/** Translate a key into `lang`, interpolating {vars}. Falls back to English. */
export function t(lang: string, key: string, vars?: Vars): string {
  const code = DICT[lang] ? lang : 'en';
  let s = DICT[code][key];
  if (s == null) s = DICT.en[key];
  if (s == null) return key;
  if (vars) {
    for (const k of Object.keys(vars)) {
      s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
    }
  }
  return s;
}

/** Translate a stored English meal label ("After meal") into `lang`. */
export function mealLabel(lang: string, storedLabel: string | null): string {
  if (!storedLabel) return '';
  const key = MEAL_KEY[storedLabel];
  return key ? t(lang, key) : storedLabel;
}

/** Format an appointment Date in the language's locale (weekday, day, month). */
export function formatWhen(lang: string, when: Date): string {
  const loc = LOCALE[DICT[lang] ? lang : 'en'];
  try {
    return when.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' });
  } catch {
    return when.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  }
}
