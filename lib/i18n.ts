import type { Lesson } from "@/lib/lessons";
import { bnLessons, bnUi } from "@/lib/locales/bn";
import { taLessons, taUi } from "@/lib/locales/ta";
import { teLessons, teUi } from "@/lib/locales/te";
import { mrLessons, mrUi } from "@/lib/locales/mr";
import { guLessons, guUi } from "@/lib/locales/gu";
import { knLessons, knUi } from "@/lib/locales/kn";
import { mlLessons, mlUi } from "@/lib/locales/ml";
import { paLessons, paUi } from "@/lib/locales/pa";
import { siteDictionaries } from "@/lib/locales/site";
import { exampleDictionaries } from "@/lib/locales/examples";

export type Locale =
  | "en"
  | "hi"
  | "bn"
  | "ta"
  | "te"
  | "mr"
  | "gu"
  | "kn"
  | "ml"
  | "pa";

/** Everything that is not English needs a dictionary entry. */
export type UiDict = Record<string, string>;

/**
 * Interface text is looked up by its English wording. Any missing entry simply
 * falls back to English, so a partly translated language never shows blanks.
 */
export function translate(
  locale: string,
  text: string,
  params?: Record<string, string | number>,
): string {
  const dict = uiDictionaries[locale as Locale];
  const extra = siteDictionaries[locale as Locale];
  const example = exampleDictionaries[locale as Locale];
  let out = dict?.[text] ?? extra?.[text] ?? example?.[text] ?? text;
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      out = out.split(`{${key}}`).join(String(value));
    }
  }
  return out;
}

export type LocalizedLesson = {
  title: string;
  summary: string;
  steps: { title: string; body: string }[];
  quiz?: { question: string; options: string[]; why: string }[];
};

export type LessonPack = Record<string, LocalizedLesson>;

/**
 * Swap the English wording of a lesson for the chosen language. Steps and quiz
 * questions are matched by position, so the examples and correct answers stay
 * exactly as they are in the English source.
 */
export function localizeLesson(lesson: Lesson, locale: string): Lesson {
  const category = translate(locale, lesson.category) as Lesson["category"];
  const pack = lessonTranslations[locale as Locale]?.[lesson.slug];

  if (pack) {
    return {
      ...lesson,
      category,
      title: pack.title,
      summary: pack.summary,
      steps: lesson.steps.map((step, index) => {
        const translated = pack.steps[index];
        return translated ? { ...step, ...translated } : step;
      }),
      quiz: lesson.quiz?.map((question, index) => {
        const translated = pack.quiz?.[index];
        if (!translated) return question;
        return {
          ...question,
          question: translated.question,
          options: translated.options,
          why: translated.why,
        };
      }),
    };
  }

  // Plus lessons share the same four gentle steps; localize those and their titles.
  if (lesson.plus) {
    const title = translate(locale, lesson.title);
    return {
      ...lesson,
      category,
      title,
      summary: translate(
        locale,
        "A Plus lesson, grouped by difficulty so you can go a little further.",
      ),
      steps: lesson.steps.map((step) => {
        if (step.title.startsWith('Watch "') && step.title.endsWith('" once')) {
          return {
            ...step,
            title: translate(locale, 'Watch "{title}" once', { title }),
            body: translate(locale, step.body),
          };
        }
        return {
          ...step,
          title: translate(locale, step.title),
          body: translate(locale, step.body),
        };
      }),
    };
  }

  return { ...lesson, category };
}

/* ------------------------------------------------------------------------- */
/* Interface                                                                  */
/* ------------------------------------------------------------------------- */

const hi: UiDict = {
  // Top bar
  Lessons: "पाठ",
  Ask: "पूछें",
  Plans: "योजनाएँ",
  "Family corner": "परिवार कोना",
  Family: "परिवार",
  Help: "सहायता",
  Account: "खाता",
  Language: "भाषा",

  // Categories
  "Smartphone basics": "स्मार्टफ़ोन की मूल बातें",
  "Messaging and communication": "संदेश और बातचीत",
  "Privacy and digital safety": "निजता और डिजिटल सुरक्षा",
  "Everyday online services": "रोज़ की ऑनलाइन सेवाएँ",
  "Money and digital payments": "पैसा और डिजिटल भुगतान",
  "Photos, files and entertainment": "तस्वीरें, फ़ाइलें और मनोरंजन",

  // Lessons page
  "Learning today": "आज सीख रहे हैं",
  "Hi {name}": "नमस्ते {name}",
  "Pick a lesson below. Everything is saved as you go.":
    "नीचे कोई पाठ चुनें। सब कुछ अपने आप सहेजा जाता है।",
  "Not you, {name}?": "{name} नहीं?",
  "Switch learner": "सीखने वाला बदलें",
  "{done} of {total} free lessons finished":
    "{total} में से {done} मुफ़्त पाठ पूरे",
  "{percent}% of the free course": "मुफ़्त कोर्स का {percent}%",
  "Start here": "यहाँ से शुरू करें",
  "The 20 regular lessons — free forever":
    "20 नियमित पाठ — हमेशा मुफ़्त",
  "about {n} minutes": "लगभग {n} मिनट",
  " · quiz": " · प्रश्नोत्तरी",
  "Test yourself — {title}": "खुद को जाँचें — {title}",
  Done: "पूरा",
  Start: "शुरू करें",
  Quiz: "प्रश्नोत्तरी",
  Plus: "प्लस",
  PLUS: "प्लस",
  "More lessons with Plus": "Plus के साथ और पाठ",
  "{n} extra": "{n} अतिरिक्त",
  "{n} lessons in this group": "इस समूह में {n} पाठ",

  // Lesson player
  "All lessons": "सभी पाठ",
  "Step {a} of {b}": "चरण {a} / {b}",
  "Read this aloud": "ज़ोर से पढ़ें",
  Stop: "रोकें",
  Back: "पीछे",
  "Next step": "अगला चरण",
  "Finish lesson": "पाठ पूरा करें",
  "Question {a} of {b}": "सवाल {a} / {b}",
  "{n} right so far": "अब तक {n} सही",
  "That's right.": "बिलकुल सही।",
  "Not quite.": "पूरी तरह सही नहीं।",
  "Next question": "अगला सवाल",
  "See my score": "मेरा स्कोर देखें",
  "Well done!": "बहुत बढ़िया!",
  "{name}, you finished {lesson}.": "{name}, आपने {lesson} पूरा किया।",
  "You got {correct} of {total} right.":
    "{total} में से {correct} सही हुए।",
  "Do it again": "फिर से करें",
  "Back to lessons": "पाठों पर वापस",
  "We could not find that lesson": "हमें वह पाठ नहीं मिला",
  "It may have moved. All lessons are on the Lessons page.":
    "शायद वह कहीं और चला गया। सभी पाठ 'पाठ' पेज पर हैं।",
  "Pick a name first": "पहले एक नाम चुनें",
  "Choose who is learning today, then open the lesson again.":
    "चुनें कि आज कौन सीख रहा है, फिर पाठ दोबारा खोलें।",
  "Choose a name": "नाम चुनें",
  "This lesson has no steps yet.": "इस पाठ में अभी कोई चरण नहीं है।",
  "You have finished this lesson before. Doing it again is a good idea.":
    "आप यह पाठ पहले पूरा कर चुके हैं। दोबारा करना अच्छा रहेगा।",

  // Welcome page
  "For older adults and their families": "बड़े-बुज़ुर्गों और उनके परिवारों के लिए",
  "Learn technology, gently.": "तकनीक सीखें, आराम से।",
  "One big step at a time — with a voice to read each step and family close by.":
    "एक बार में एक बड़ा कदम — हर कदम पढ़ने के लिए आवाज़ और पास में परिवार।",
  "Create my account": "मेरा खाता बनाएँ",
  "Sign in": "साइन इन करें",
  "Free to start": "शुरू करना मुफ़्त",
  "No ads": "कोई विज्ञापन नहीं",
  "No pressure": "कोई जल्दी नहीं",
  "Why families choose GentleLearn": "परिवार GentleLearn क्यों चुनते हैं",
  "Big, clear lessons": "बड़े, साफ़ पाठ",
  "Large buttons, simple words, one step at a time.":
    "बड़े बटन, आसान शब्द, एक बार में एक कदम।",
  "Hear every step, hands-free whenever you like.":
    "हर कदम सुनें, जब चाहें बिना हाथ लगाए।",
  "See progress and answer questions with confidence.":
    "प्रगति देखें और भरोसे से सवालों के जवाब दें।",
  "How it works": "यह कैसे काम करता है",
  "Make an account": "खाता बनाएँ",
  "Just a phone number and a password.": "बस एक फ़ोन नंबर और पासवर्ड।",
  "Add your name": "अपना नाम जोड़ें",
  "So lessons greet you properly.": "ताकि पाठ आपको नाम से बुलाएँ।",
  "Start a lesson": "पाठ शुरू करें",
  "Pause any time — progress is saved.": "कभी भी रुकें — प्रगति सहेजी जाती है।",
  "Everyday skills, made simple": "रोज़ के कौशल, आसान बनाए",
  "Plus adds 60 more": "Plus में 60 और",
  "Payment plans": "भुगतान योजनाएँ",
  "Free is yours today — nothing to pay.":
    "आज मुफ़्त आपका है — कुछ नहीं देना।",
  Free: "मुफ़्त",
  "always free": "हमेशा मुफ़्त",
  "All 20 regular lessons": "सभी 20 नियमित पाठ",
  "per month": "प्रति माह",
  "60 extra lessons": "60 अतिरिक्त पाठ",
  "Everything in Plus": "Plus की सब कुछ",
  "For 10 people": "10 लोगों के लिए",
  "Payments are coming soon. No payment is taken today.":
    "भुगतान जल्द आ रहा है। आज कोई भुगतान नहीं लिया जाता।",
  "See all plans": "सभी योजनाएँ देखें",
  "Not sure how to sign in?": "साइन इन करना नहीं आता?",
  "A few gentle steps. No rush at all.": "कुछ आसान कदम। कोई जल्दी नहीं।",
  "Made for calm, confident learning.":
    "शांत, भरोसेमंद सीखने के लिए बनाया गया।",

  // Login and account errors
  "Create your account": "अपना खाता बनाएँ",
  "Welcome back": "फिर से स्वागत है",
  "Use your phone number and a password. One account for your family.":
    "अपना फ़ोन नंबर और पासवर्ड इस्तेमाल करें। पूरे परिवार के लिए एक खाता।",
  "Type your phone number and password to sign in.":
    "साइन इन करने के लिए फ़ोन नंबर और पासवर्ड लिखें।",
  "Phone number": "फ़ोन नंबर",
  Password: "पासवर्ड",
  "Type your password again": "पासवर्ड फिर से लिखें",
  "One moment…": "एक पल…",
  "Already have an account? Sign in": "पहले से खाता है? साइन इन करें",
  "New here? Create my account": "नए हैं? मेरा खाता बनाएँ",
  "Your account is kept private and safe.":
    "आपका खाता निजी और सुरक्षित रहता है।",
  "The two passwords do not match. Please type them again.":
    "दोनों पासवर्ड मेल नहीं खाते। कृपया फिर से लिखें।",
  "Something went wrong. Please try again.": "कुछ गड़बड़ हुई। फिर से कोशिश करें।",
  "Please type a 10-digit mobile number.": "10 अंकों का मोबाइल नंबर लिखें।",
  "Please choose a password of 6 letters or more.":
    "कम से कम 6 अक्षरों का पासवर्ड चुनें।",
  "This number already has an account. Please sign in instead.":
    "इस नंबर का खाता पहले से है। कृपया साइन इन करें।",
  "That phone number or password does not match. Please try again.":
    "फ़ोन नंबर या पासवर्ड मेल नहीं खाता। फिर से कोशिश करें।",
  "We could not find an account with that number.":
    "उस नंबर का कोई खाता नहीं मिला।",
  "That password does not match. Please try again.":
    "वह पासवर्ड मेल नहीं खाता। फिर से कोशिश करें।",
  "Could not reach the server. Please check your connection.":
    "सर्वर तक नहीं पहुँच सके। अपना कनेक्शन जाँचें।",


  // Ask page, AI tutor, Plus lesson titles, helpline banner and shared labels
  "Ask another question": "दूसरा सवाल पूछें",
  "Ask any question and get an instant, step-by-step answer from your AI tutor. Your question is also saved to the Family corner.": "कोई भी सवाल पूछें और अपने AI ट्यूटर से तुरंत, स्टेप-बाय-स्टेप जवाब पाएं। आपका सवाल फैमिली कॉर्नर में भी सेव हो जाता है।",
  "Ask the tutor": "ट्यूटर से पूछें",
  "Could not reach the AI tutor. Please try again.": "AI ट्यूटर से संपर्क नहीं हो पाया। कृपया दोबारा कोशिश करें।",
  "On": "चालू",
  "Read aloud": "बोलकर सुनें",
  "The AI tutor could not answer right now. Please try again.": "AI ट्यूटर अभी जवाब नहीं दे सका। कृपया दोबारा कोशिश करें।",
  "The tutor is thinking…": "ट्यूटर सोच रहा है…",
  "Thinking…": "सोच रहा है…",
  "Translating…": "अनुवाद हो रहा है…",
  "Try again": "फिर से कोशिश करें",
  "Type your question and the tutor will answer using this lesson.": "अपना सवाल टाइप करें और ट्यूटर इस पाठ का उपयोग करके जवाब देगा।",
  "Unlimited questions (paid plan)": "असीमित सवाल (पेड प्लान)",
  "{remaining} of 3 free questions left today": "आज के 3 मुफ्त सवालों में से {remaining} बाकी हैं",
  "Get comfortable first": "पहले आराम से बैठ जाएं",
  "Sit somewhere quiet and keep your phone in your hand. There is no timer, and you can pause whenever you like.": "किसी शांत जगह पर बैठें और अपना फोन हाथ में रखें। कोई टाइमर नहीं है, और जब चाहें तब रोक सकते हैं।",
  "Watch \"{title}\" once": "\"{title}\" एक बार देखें",
  "Read the step on the screen, then tap Read this aloud to hear it in your language before you try it.": "स्क्रीन पर दिया गया स्टेप पढ़ें, फिर खुद कोशिश करने से पहले अपनी भाषा में सुनने के लिए 'बोलकर सुनें' पर टैप करें।",
  "Try it yourself": "खुद कोशिश करें",
  "Open the app on your phone and follow along at your own speed. If a step feels confusing, tap Back and read it again.": "अपने फोन पर ऐप खोलें और अपनी गति से आगे बढ़ें। अगर कोई स्टेप मुश्किल लगे, तो 'पीछे जाएं' पर टैप करें और उसे दोबारा पढ़ें।",
  "Practise again tomorrow": "कल फिर से अभ्यास करें",
  "A short repeat the next day is what makes it stick. Come back to this lesson any time from the Lessons page.": "अगले दिन थोड़ा सा दोहराने से चीज़ें पक्की हो जाती हैं। 'लेसन्स' पेज से किसी भी समय इस पाठ पर वापस आएं।",
  "A Plus lesson, grouped by difficulty so you can go a little further.": "एक Plus पाठ, कठिनाائی के अनुसार समूहीकृत ताकि आप थोड़ा और आगे बढ़ सकें।",
  "Lost money? Call 1930": "पैसे खो गए? 1930 पर कॉल करें",
  "Cyber fraud helpline — free, available 24 hours.": "साइबर फ्रॉड हेल्पलाइन — मुफ्त, 24 घंटे उपलब्ध।",
  "Call 1930": "1930 पर कॉल करें",
  "Main": "मुख्य",
  "A phone showing a video call between a grandmother and her grandchild, with the GentleLearn bunny beside it": "एक फोन जिसमें एक दादी और उनके पोते-पोती के बीच वीडियो कॉल दिख रही है, और पास में GentleLearn बनी है",
  "Request failed": "अनुरोध विफल रहा",
  "Invalid request.": "अमान्य अनुरोध।",
  "GEMINI_API_KEY is not configured on the server.": "सर्वर पर GEMINI_API_KEY कॉन्फ़िगर नहीं है।",
  "Translation failed.": "अनुवाद विफल रहा।",
  "Question is required.": "सवाल पूछना आवश्यक है।",
  "The AI tutor did not return an answer. Please try again.": "AI ट्यूटर ने उत्तर नहीं दिया। कृपया फिर से कोशिश करें।",
  "The AI tutor is busy right now. Please try again in a few seconds.": "AI ट्यूटर अभी व्यस्त है। कृपया कुछ सेकंड बाद फिर से कोशिश करें।",
  "The AI tutor is busy right now. Please try again in a moment.": "AI ट्यूटर अभी व्यस्त है। कृपया थोड़ी देर में फिर से कोशिश करें।",
  "Master your home screen": "अपनी होम स्क्रीन चलाना सीखें",
  "Make text bigger and easier to read": "लिखावट को बड़ा और पढ़ने में आसान बनाएं",
  "Understand phone notifications": "फोन के नोटिफ़िकेशन को समझें",
  "Connect to Wi-Fi safely": "सुरक्षित रूप से Wi-Fi से कनेक्ट करें",
  "Keep your phone charged and healthy": "अपने फोन को चार्ज और सुरक्षित रखें",
  "Use your voice to control your phone": "बोलकर अपने फोन को नियंत्रित करें",
  "Type messages without difficulty": "आसानी से संदेश टाइप करें",
  "Save and organise contacts": "संपर्क (कॉल करने के नंबर) सेव और व्यवस्थित करें",
  "Set alarms, timers, and reminders": "अलार्म, टाइमर और रिमाइंडर सेट करें",
  "Send and listen to voice messages": "बोलकर संदेश भेजें और सुनें",
  "Use emojis and stickers": "इमोजी और स्टिकर का उपयोग करें",
  "Share a contact with someone": "किसी के साथ संपर्क (नंबर) साझा करें",
  "Find, pin, and delete messages": "संदेश ढूंढें, पिन करें और हटाएं",
  "Create a strong phone passcode": "फोन का एक मजबूत पासकोड बनाएं",
  "Update your phone and apps": "अपने फोन और ऐप्स को अपडेट करें",
  "Use a QR code safely": "सुरक्षित तरीके से QR कोड का उपयोग करें",
  "Understand UPI payment basics": "UPI भुगतान की बुनियादी बातें समझें",
  "Take clear photos": "साफ और स्पष्ट तस्वीरें लें",
  "Create and find photo albums": "फोटो एल्बम बनाएं और ढूंढें",
  "Watch videos with subtitles": "सबटाइटल के साथ वीडियो देखें",
  "Listen to music and podcasts": "संगीत और पॉडकास्ट सुनें",
  "Read books and newspapers online": "ऑनलाइन किताबें और अखबार पढ़ें",
  "Find your way with Maps": "Maps की मदद से रास्ता ढूंढें",
  "Free up space on your phone": "अपने फोन में खाली जगह (स्टोरेज) बनाएं",
  "Join and manage family group chats": "पारिवारिक ग्रुप चैट में शामिल हों और उन्हें संभालें",
  "Share your screen on a video call": "वीडियो कॉल पर अपनी स्क्रीन शेयर करें",
  "Send photos and documents by email": "ईमेल से फोटो और दस्तावेज़ भेजें",
  "Translate messages into your language": "संदेशों को अपनी भाषा में अनुवाद करें",
  "Block unwanted callers and messages": "अनचाहे कॉलर और संदेशों को ब्लॉक करें",
  "Store passwords safely": "पासवर्ड सुरक्षित रखें",
  "Share your location only when needed": "ज़रूरत पड़ने पर ही अपनी लोकेशन शेयर करें",
  "Report a suspicious message": "संदिग्ध संदेश की रिपोर्ट करें",
  "Protect personal information online": "ऑनलाइन व्यक्तिगत जानकारी सुरक्षित रखें",
  "Book a doctor's appointment online": "ऑनलाइन डॉक्टर का अपॉइंटमेंट बुक करें",
  "Order groceries online": "ऑनलाइन किराने का सामान मंगाएं",
  "Book a taxi or auto": "टैक्सी या ऑटो बुक करें",
  "Check bus and train information": "बस और ट्रेन की जानकारी देखें",
  "Make a video appointment with a doctor": "डॉक्टर के साथ वीडियो अपॉइंटमेंट लें",
  "Download and print a document": "दस्तावेज़ डाउनलोड और प्रिंट करें",
  "Check a bank transaction": "बैंक लेनदेन की जाँच करें",
  "Download a bank statement": "बैंक स्टेटमेंट डाउनलोड करें",
  "Set a spending alert": "खर्च का अलर्ट सेट करें",
  "Pay utility bills online": "ऑनलाइन बिजली-पानी के बिल भरें",
  "Recharge a phone or data plan": "फोन या डेटा प्लान रिचार्ज करें",
  "Delete duplicate photos safely": "एक जैसी फोटो सुरक्षित रूप से हटाएं",
  "Join an online hobby class": "ऑनलाइन हॅाबी क्लास से जुड़ें",
  "Pay at a shop with your phone": "दुकान पर अपने फोन से भुगतान करें",
  "Fix microphone and camera problems": "माइक्रोफोन और कैमरे की समस्या ठीक करें",
  "Turn on two-step verification": "टू-स्टेप वेरिफिकेशन चालू करें",
  "Control what apps can access": "कंट्रोल करें कि ऐप्स क्या एक्सेस कर सकते हैं",
  "Recognise deepfake photos and videos": "डीपफेक फोटो और वीडियो पहचानें",
  "Secure a lost or stolen phone": "खोए या चोरी हुए फोन को सुरक्षित करें",
  "Book tickets for travel or events": "यात्रा या कार्यक्रमों के लिए टिकट बुक करें",
  "Use government service websites": "सरकारी सेवा की वेबसाइटों का उपयोग करें",
  "Recognise payment requests versus payments": "पेमेंट रिक्वेस्ट और भुगतान में अंतर पहचानें",
  "Understand refunds and failed payments": "रिफंड और विफल भुगतान के बारे में समझें",
  "Know what to do after a suspected payment scam": "जानें कि किसी संदिग्ध भुगतान घोटाले के बाद क्या करना चाहिए",
  "Back up photos and contacts": "फ़ोटो और कॉन्टैक्ट्स का बैकअप लें",
  "Cast a phone screen to a television": "फ़ोन की स्क्रीन को टेलीविज़न पर कास्ट करें",
  "Use accessibility features": "अक्सेसिबिलिटी (सहूलियत) फ़ीचर्स का उपयोग करें",
};

export const uiDictionaries: Record<Locale, UiDict> = {
  en: {},
  hi,
  bn: bnUi,
  ta: taUi,
  te: teUi,
  mr: mrUi,
  gu: guUi,
  kn: knUi,
  ml: mlUi,
  pa: paUi,
};

/* ------------------------------------------------------------------------- */
/* The ten free lessons and the safety quiz                                   */
/* ------------------------------------------------------------------------- */

const hiLessons: LessonPack = {
  "call-my-grandchild": {
    title: "अपने पोते-पोती को कॉल करें",
    summary: "पहली वीडियो कॉल — ऐप खोलने से लेकर विदा कहने तक।",
    steps: [
      {
        title: "वीडियो कॉल ऐप ढूँढ़ें",
        body: "अपने फ़ोन पर कैमरा या फ़ोन का चिह्न देखें। यह अक्सर हरा या नीला होता है, और नीचे ऐप का नाम लिखा होता है।",
      },
      {
        title: "पोते-पोती से अपना ऐप खोलने को कहें",
        body: "उनसे कहें कि वे अपने फ़ोन या टैबलेट पर वीडियो कॉल ऐप खोलकर रखें, जब तक आप कॉल करें।",
      },
      {
        title: "उनका नाम दबाएँ, फिर कैमरा",
        body: "जिसे कॉल करना है उसका नाम दबाएँ। फिर कैमरा वाला बटन दबाएँ, जो छोटे वीडियो कैमरे जैसा दिखता है।",
      },
      {
        title: "नमस्ते कहें, फिर बात खत्म करें",
        body: "उनका चेहरा आने का इंतज़ार करें, फिर नमस्ते कहें। बात खत्म होने पर लाल बटन दबाकर कॉल बंद करें।",
      },
    ],
  },
  "spot-a-trick-email": {
    title: "धोखे वाला ईमेल पहचानें",
    summary: "चार आसान संकेत, जो बताते हैं कि ईमेल उसका नहीं है जो वह कहता है।",
    steps: [
      {
        title: "देखें किसने भेजा है",
        body: "धोखे वाला ईमेल अक्सर किसी जाने-पहचाने नाम की जगह लंबे, अजीब पते से आता है। पूरा पता देखने के लिए भेजने वाले का नाम दबाएँ।",
      },
      {
        title: "देखें वह आपको कैसे बुलाता है",
        body: "असली बैंक आमतौर पर आपका नाम लिखते हैं। 'प्रिय ग्राहक' या 'प्रिय उपयोगकर्ता' से शुरू होने वाला संदेश अक्सर नकली होता है।",
      },
      {
        title: "जल्दबाज़ी पर ध्यान दें",
        body: "'तुरंत', 'अभी करें' या 'आपका खाता बंद हो जाएगा' जैसे शब्द आपको जल्दी में डालने के लिए होते हैं। ठहरें — असली दफ़्तर आपको समय देते हैं।",
      },
      {
        title: "लिंक पर न दबाएँ",
        body: "ईमेल बंद करें और अपने बैंक का अपना ऐप खोलें। अगर फिर भी शक हो, तो कुछ भी करने से पहले परिवार के किसी सदस्य को दिखाएँ।",
      },
    ],
  },
  "pay-a-bill-from-home": {
    title: "घर से बिल भरें",
    summary: "कुर्सी से उठे बिना बिजली या पानी का बिल भरें।",
    steps: [
      {
        title: "अपना बैंक ऐप खोलें",
        body: "फ़ोन पर अपने बैंक का ऐप दबाएँ और हमेशा की तरह साइन इन करें। किसी के भेजे लिंक से कभी साइन इन न करें।",
      },
      {
        title: "जो बिल भरना है उसे चुनें",
        body: "'भुगतान', 'बिल' या 'बिल पेमेंट' जैसे शब्द ढूँढ़ें। फिर सूची में से वह कंपनी चुनें जिसे भुगतान करना है।",
      },
      {
        title: "रकम और नाम जाँचें",
        body: "कंपनी का नाम और रकम बोलकर पढ़ें। आगे बढ़ने से पहले देखें कि नाम बिलकुल सही है।",
      },
      {
        title: "पुष्टि करें, फिर रसीद रखें",
        body: "'पुष्टि करें' या 'भुगतान करें' दबाएँ। रसीद दिखेगी — स्क्रीनशॉट ले लें, ताकि भुगतान का सबूत आपके पास रहे।",
      },
    ],
  },
  "tell-a-real-website": {
    title: "असली वेबसाइट पहचानें",
    summary: "कुछ भी निजी लिखने से पहले पता पट्टी कैसे जाँचें।",
    steps: [
      {
        title: "पता पट्टी ढूँढ़ें",
        body: "पता पट्टी स्क्रीन के ऊपर वाला लंबा सफ़ेद डिब्बा है। यह बताती है कि आप किस वेबसाइट पर हैं।",
      },
      {
        title: "ताले का चिह्न देखें",
        body: "छोटा ताला का मतलब है कि कनेक्शन निजी है। ताला न हो तो पासवर्ड या कार्ड का नंबर न लिखें।",
      },
      {
        title: "नाम अक्षर-अक्षर पढ़ें",
        body: "नकली साइटें अतिरिक्त अक्षर जोड़ देती हैं, जैसे 'amazoon' या 'icici-bank'। नाम धीरे पढ़ें और सोचें कि आपने क्या उम्मीद की थी।",
      },
      {
        title: "शक हो तो खुद लिखें",
        body: "पेज बंद करें और वेबसाइट का नाम पता पट्टी में खुद लिखें। यह किसी लिंक पर दबाने से हमेशा सुरक्षित है।",
      },
    ],
  },
  "open-the-photos-grandkids-send": {
    title: "पोते-पोतियों की भेजी तस्वीरें खोलें",
    summary: "परिवार की भेजी तस्वीरें खोलें, सहेजें और फिर से ढूँढ़ें।",
    steps: [
      {
        title: "अपने संदेश खोलें",
        body: "अपना संदेश ऐप दबाएँ और पोते-पोती से हुई बातचीत ढूँढ़ें। छोटा तस्वीर का चिह्न बताता है कि फोटो आई है।",
      },
      {
        title: "तस्वीर पर दबाएँ",
        body: "तस्वीर को बड़ा करने के लिए उस पर एक बार दबाएँ। और बड़ा चाहिए तो फिर दबाएँ।",
      },
      {
        title: "फ़ोन में सहेजें",
        body: "'सहेजें' जैसा शब्द या नीचे की ओर छोटा तीर ढूँढ़ें। एक बार दबाएँ, तस्वीर फ़ोन में सहेज जाएगी।",
      },
      {
        title: "'फ़ोटो' में फिर ढूँढ़ें",
        body: "अपना फ़ोटो ऐप खोलें। सहेजी तस्वीर सबसे ऊपर की नई तस्वीरों में मिलेगी।",
      },
    ],
  },
  "never-share-your-secret-code-otp": {
    title: "अपना गुप्त कोड (OTP) कभी साझा न करें",
    summary: "छह अंकों का कोड सिर्फ़ आपके लिए है। कोई असली व्यक्ति उसे कभी नहीं माँगेगा।",
    steps: [
      {
        title: "कोड क्या है, जानें",
        body: "साइन इन या भुगतान करते समय संदेश से छोटा कोड आता है। यह साबित करता है कि आप ही हैं। इसे कभी-कभी OTP कहते हैं।",
      },
      {
        title: "कोई असली व्यक्ति इसे नहीं माँगेगा",
        body: "आपका बैंक, पुलिस या डिलीवरी कंपनी कभी फ़ोन करके कोड बोलने को नहीं कहेगी।",
      },
      {
        title: "कोई माँगे तो मना करें",
        body: "'मैं यह साझा नहीं करूँगा' कहें और फ़ोन काट दें। जो आपका पैसा लेना चाहता है, उससे विनम्रता ज़रूरी नहीं।",
      },
      {
        title: "परिवार को बताएँ",
        body: "जो हुआ वह परिवार में किसी को बताएँ। आपकी कोई गलती नहीं है, और बताने से पैसा सुरक्षित रहता है।",
      },
    ],
  },
  "say-no-to-fake-prizes": {
    title: "नकली इनामों को ना कहें",
    summary: "अगर आपने भाग नहीं लिया, तो आप जीते नहीं।",
    steps: [
      {
        title: "जिस इनाम में आपने भाग नहीं लिया, वह असली नहीं",
        body: "जिस लॉटरी में आप शामिल ही नहीं हुए, उसे जीता नहीं जा सकता। 'आप जीत गए' कहने वाला संदेश लगभग हमेशा धोखा होता है।",
      },
      {
        title: "इनाम पाने के लिए कभी पैसे न दें",
        body: "किसी असली इनाम के लिए पहले फ़ीस, टैक्स या गिफ़्ट कार्ड नहीं देना पड़ता। यह माँग ही धोखा है।",
      },
      {
        title: "अपनी जानकारी साझा न करें",
        body: "कुछ भी पाने के लिए अपना नाम, पता, बैंक विवरण या पहचान पत्र की तस्वीर न भेजें।",
      },
      {
        title: "संदेश हटा दें",
        body: "संदेश हटाएँ और नंबर ब्लॉक करें। आप उनके जवाब के बिना रह सकते हैं।",
      },
    ],
  },
  "dont-fall-for-fake-official-calls": {
    title: "अफ़सरों के नाम पर आए नकली फ़ोन से बचें",
    summary: "जो खुद को बैंक या पुलिस वाला बताए, वह अक्सर वह नहीं होता।",
    steps: [
      {
        title: "असली दफ़्तर फ़ोन पर पैसे नहीं माँगते",
        body: "बैंक, पुलिस और सरकारी दफ़्तर फ़ोन करके तुरंत भुगतान या 'सुरक्षित खाते' में पैसे भेजने को नहीं कहते।",
      },
      {
        title: "नाम और विभाग पूछें",
        body: "धीरे पूछें और लिख लें। असली अफ़सर बुरा नहीं मानेगा। नकली वाला बेचैन हो जाएगा।",
      },
      {
        title: "जाने-पहचाने नंबर पर वापस कॉल करें",
        body: "फ़ोन काटें और अपने कार्ड या बिल पर लिखे नंबर पर दफ़्तर को फ़ोन करें, उनके दिए नंबर पर कभी नहीं।",
      },
      {
        title: "दबाव लगे तो फ़ोन रख दें",
        body: "अगर दिल ज़ोर से धड़क रहा है, तो यही संकेत है कि फ़ोन रख दें। आप पहले परिवार से बात कर सकते हैं।",
      },
    ],
  },
  "stay-away-from-strange-links-and-apps": {
    title: "अजीब लिंक और ऐप्स से दूर रहें",
    summary: "अनजान नंबरों के लिंक और स्टोर से बाहर के ऐप्स।",
    steps: [
      {
        title: "अनजान नंबरों के लिंक पर न दबाएँ",
        body: "संदेश कितना भी दोस्ताना लगे, अनजान नंबर का लिंक कुछ नुकसानदेह इंस्टॉल कर सकता है।",
      },
      {
        title: "ऐप का नाम और बनाने वाला देखें",
        body: "इंस्टॉल करने से पहले ऐप का नाम और उसे बनाने वाले का नाम पढ़ें। ग़लत लिखा नाम चेतावनी है।",
      },
      {
        title: "सिर्फ़ आधिकारिक स्टोर से इंस्टॉल करें",
        body: "फ़ोन पर Play Store या App Store का इस्तेमाल करें। संदेश से आई कोई भी फ़ाइल छोड़ दें।",
      },
      {
        title: "कुछ नया इंस्टॉल करने से पहले पूछें",
        body: "परिवार के किसी सदस्य से साथ देखने को कहें। दो जोड़ी आँखें एक से बेहतर हैं।",
      },
    ],
  },
  "check-first-when-family-is-in-trouble": {
    title: "'परिवार' मुसीबत में हो तो पहले जाँचें",
    summary: "ठग खुद को ऐसा रिश्तेदार बताते हैं जिसे फौरन पैसे चाहिए।",
    steps: [
      {
        title: "ठग परिवार का रूप धरते हैं",
        body: "वे जाना-पहचाना फ़ोटो और नाम इस्तेमाल कर सकते हैं, नए नंबर से, यह कहकर कि उनका फ़ोन टूट गया है।",
      },
      {
        title: "उस व्यक्ति को उनके पुराने नंबर पर कॉल करें",
        body: "नए नंबर का जवाब न दें। उस व्यक्ति के लिए पहले से सहेजे नंबर पर फ़ोन करें।",
      },
      {
        title: "ऐसा सवाल पूछें जो सिर्फ़ वही जानता हो",
        body: "कुछ निजी पर हानिरहित पूछें, जैसे उनके पहले पालतू का नाम या उनका पुराना घर।",
      },
      {
        title: "जल्दी में कभी पैसे न भेजें",
        body: "कितनी भी जल्दी क्यों न लगे, तब तक रुकें जब तक उनकी असली आवाज़ में बात न हो जाए।",
      },
    ],
  },
  "the-safety-quiz": {
    title: "सुरक्षा प्रश्नोत्तरी",
    summary: "बीस सौम्य प्रश्न - आपके प्रत्येक 20 पाठों में से एक। कोई टाइमर नहीं, कोई निशान नहीं.",
    steps: [],
    quiz: [
      {
        question:
          "कोई फ़ोन करके कहता है कि वह आपके बैंक से है। वह आपके फ़ोन पर आए कोड को माँगता है। आप क्या करेंगे?",
        options: ["कोड उसे बोल दें", "मना करें और फ़ोन काट दें", "संदेश से भेज दें"],
        why: "आपका कोड सिर्फ़ आपके लिए है। असली बैंक कभी नहीं माँगेगा।",
      },
      {
        question:
          "संदेश कहता है कि आपने इनाम जीता है, पर पहले छोटी फ़ीस देनी होगी। यह क्या है?",
        options: ["असली इनाम", "धोखा", "बैंक का ऑफ़र"],
        why: "कोई असली इनाम मिलने से पहले पैसे नहीं माँगता।",
      },
      {
        question: "कैसे पता चले कि वेबसाइट इस्तेमाल करना ज़्यादा सुरक्षित है?",
        options: [
          "उसमें चमकीले रंग हैं",
          "पता पट्टी में ताला दिखता है",
          "वह जल्दी खुलती है",
        ],
        why: "ताला बताता है कि कनेक्शन निजी है। यह गारंटी नहीं, पर ताले का न होना चेतावनी है।",
      },
      {
        question:
          "आपका 'पोता' नए नंबर से संदेश भेजकर फौरन पैसे माँगता है। आप पहले क्या करेंगे?",
        options: [
          "जल्दी से पैसे भेज दें",
          "उसके पुराने नंबर पर कॉल करके जाँचें",
          "नए नंबर पर जवाब दें",
        ],
        why: "कुछ भी भेजने से पहले हमेशा उसी नंबर पर जाँचें जो आप पहले से जानते हैं।",
      },
      {
        question: "अनजान नंबर से एक लिंक आता है। सबसे सुरक्षित क्या है?",
        options: ["देखने के लिए उस पर दबाएँ", "बिना दबाए हटा दें", "किसी दोस्त को भेज दें"],
        why: "अनजान नंबरों के लिंक नुकसानदेह चीज़ें इंस्टॉल कर सकते हैं। उन्हें हटा दें।",
      },
      {
        question: "कोई फोन करके कहता है कि वह आपके बैंक से है और आपके फोन पर 6 अंकों का ओटीपी कोड मांगता है। आप क्या करते हैं?",
        options: ["उन्हें कोड पढ़ें", "ना कहो और तुरंत फोन काट दो", "इसके बजाय इसे एसएमएस द्वारा भेजें"],
        why: "आपका OTP सिर्फ आपके लिए है. कोई भी वास्तविक बैंक या कार्यालय कभी भी इसकी मांग नहीं करेगा।",
      },
      {
        question: "एक संदेश में कहा गया है कि आपने लॉटरी का पुरस्कार जीता है, लेकिन आपको पहले एक छोटा सा शुल्क देना होगा। यह क्या है?",
        options: ["एक वास्तविक पुरस्कार", "एक नकली पुरस्कार युक्ति", "एक बैंक उपहार"],
        why: "जिस पुरस्कार के लिए आपने कभी प्रवेश नहीं किया वह वास्तविक नहीं है, और आप पुरस्कार प्राप्त करने के लिए कभी भी भुगतान नहीं करते हैं।",
      },
      {
        question: "फोन करने वाला व्यक्ति खुद को पुलिस या कर अधिकारी होने का दावा करता है और फोन पर तत्काल भुगतान की मांग करता है। तुम्हे क्या करना चाहिए?",
        options: ["तुरंत भुगतान करें ताकि वे नाराज न हों", "फ़ोन रखें और उस वास्तविक कार्यालय नंबर पर कॉल करें जिस पर आपको भरोसा है", "अपना बैंक कार्ड नंबर साझा करें"],
        why: "वास्तविक सरकारी कार्यालय कभी भी फोन कॉल पर तत्काल पैसे की मांग नहीं करते हैं।",
      },
      {
        question: "किसी अज्ञात नंबर से एक लिंक या ऐप फ़ाइल आती है। सबसे सुरक्षित विकल्प क्या है?",
        options: ["यह क्या है यह देखने के लिए इसे टैप करें", "इसे टैप किए बिना हटाएं और केवल आधिकारिक ऐप स्टोर का उपयोग करें", "इसे अपने परिवार समूह को अग्रेषित करें"],
        why: "अज्ञात लिंक और फ़ाइलें आपके फ़ोन को नुकसान पहुंचा सकती हैं। उन्हें हमेशा हटा दें.",
      },
      {
        question: "आपका पोता एक नए नंबर से तत्काल पैसे मांगने के लिए संदेश भेजता है। आप पहले क्या करते हैं?",
        options: ["जल्दी से पैसे भेजो", "जाँच करने के लिए उसके सामान्य रूप से सहेजे गए फ़ोन नंबर पर कॉल करें", "उसके बैंक विवरण मांगते हुए उत्तर दें"],
        why: "पैसे भेजने से पहले हमेशा उस व्यक्ति को उनके नियमित रूप से सहेजे गए नंबर पर कॉल करें।",
      },
      {
        question: "किसी एआई सहायक से दवा या स्वास्थ्य लक्षण के बारे में पूछने के बाद, आपको हमेशा क्या करना चाहिए?",
        options: ["अपने टेबलेट तुरंत बदलें", "कोई भी दवा बदलने से पहले अपने डॉक्टर से पुष्टि कर लें", "अपने डॉक्टर की उपेक्षा करें"],
        why: "एआई शब्दों को सरलता से समझाने में मदद करता है, लेकिन केवल आपके डॉक्टर को ही आपके उपचार का मार्गदर्शन करना चाहिए।",
      },
      {
        question: "किसी बैंक पत्र या बिल को समझाने के लिए एआई हेल्पर में चिपकाने से पहले, आपको सबसे पहले क्या हटाना चाहिए?",
        options: ["पत्र की तारीख", "आपका पूरा बैंक खाता नंबर, आधार या पासवर्ड", "सबसे ऊपर अभिवादन"],
        why: "टेक्स्ट चिपकाने से पहले हमेशा निजी खाता नंबर और पासवर्ड हटा दें।",
      },
      {
        question: "एक कॉल ऐसा लगता है जैसे आपका रिश्तेदार पैसे के लिए रो रहा हो, या एक वीडियो में एक सेलिब्रिटी को गारंटीशुदा मुनाफे का वादा करते हुए दिखाया गया है। यह क्या हो सकता है?",
        options: ["एक गारंटीशुदा निवेश", "एक एआई-फर्जी आवाज या घोटाला वीडियो", "एक बैंक घोषणा"],
        why: "घोटालेबाज आवाज़ों और चेहरों की नकल करने के लिए AI का उपयोग करते हैं। हमेशा फ़ोन रखें और सीधे अपने रिश्तेदार को कॉल करें।",
      },
      {
        question: "यदि व्हाट्सएप संदेश टाइप करते समय कीबोर्ड के अक्षर बहुत छोटे लगते हैं, तो कौन सा आइकन आपको अपना संदेश बोलने देता है?",
        options: ["कैमरा आइकन", "आपके कीबोर्ड पर छोटा माइक्रोफ़ोन आइकन", "बैटरी आइकन"],
        why: "कीबोर्ड माइक्रोफ़ोन को टैप करने से आपके बोले गए शब्द लिखित पाठ में बदल जाते हैं।",
      },
      {
        question: "आप रात में स्पैम कॉल को कैसे शांत कर सकते हैं जबकि आप अपने बच्चों या जीवनसाथी को कॉल करने दें?",
        options: ["अपना फ़ोन पूरी तरह से बंद कर दें", "परेशान न करें चालू करें और पसंदीदा संपर्कों को अनुमति दें", "अपना फ़ोन दूसरे कमरे में रख दो"],
        why: "डू नॉट डिस्टर्ब आपके पसंदीदा से कॉल की अनुमति देते हुए देर रात के स्पैम को शांत करता है।",
      },
      {
        question: "अकेले ऑटो या कैब लेते समय आप अपने परिवार को कैसे बता सकते हैं कि आप सुरक्षित पहुंच गए हैं?",
        options: ["उन्हें एक खाली फोटो भेजें", "व्हाट्सएप पर 1 घंटे के लिए अपनी लाइव लोकेशन शेयर करें", "मोबाइल डेटा बंद करें"],
        why: "अपना लाइव स्थान साझा करने से परिवार आपकी यात्रा पर तब तक नज़र रखता है जब तक आप सुरक्षित रूप से नहीं पहुंच जाते।",
      },
      {
        question: "आपका फ़ोन कहता है कि स्टोरेज फुल है। आप अपनी निजी पारिवारिक फ़ोटो हटाए बिना स्थान कैसे खाली कर सकते हैं?",
        options: ["अपनी संपूर्ण फ़ोटो गैलरी हटाएँ", "व्हाट्सएप मैनेज स्टोरेज खोलें और बड़े फॉरवर्ड किए गए वीडियो को हटा दें", "नया फोन खरीदें"],
        why: "अग्रेषित व्हाट्सएप वीडियो को हटाने से आपकी गैलरी सुरक्षित रहते हुए स्थान खाली हो जाता है।",
      },
      {
        question: "अपने फोन से बुक किए गए ऑटो या कैब के अंदर कदम रखने से पहले आपको सबसे पहले क्या जांचना चाहिए?",
        options: ["सीटों का रंग", "कि गाड़ी का नंबर प्लेट आपके ऐप से मेल खाता हो", "ड्राइवर का वॉलपेपर"],
        why: "हमेशा पहले नंबर प्लेट का मिलान करें, फिर अंदर बैठने के बाद अपना 4 अंकों का पिन साझा करें।",
      },
      {
        question: "आप अपना 4- या 6-अंकीय UPI पिन कब दर्ज करते हैं?",
        options: ["धनवापसी या पुरस्कार प्राप्त करने के लिए", "केवल तभी जब आप अपने खाते से पैसे भेज रहे हों", "जब भी कोई कॉलर आपसे इसे टेस्ट करने के लिए कहे"],
        why: "आप पैसे प्राप्त करने के लिए कभी भी यूपीआई पिन दर्ज नहीं करते हैं - केवल पैसे भेजने के लिए।",
      },
      {
        question: "आपकी लॉक स्क्रीन पर आपातकालीन संपर्क और आपके रक्त समूह को सहेजना क्यों सहायक है?",
        options: ["इससे बैटरी अधिक समय तक चलती है", "मददगार आपके पासकोड की आवश्यकता के बिना एक टैप में आपके परिवार को कॉल कर सकते हैं", "यह स्पैम संदेशों को ब्लॉक करता है"],
        why: "आपकी लॉक स्क्रीन पर आपातकालीन जानकारी डॉक्टरों या सहायकों को तुरंत आपके परिवार तक पहुंचने देती है।",
      },
    ],
  },

  "ask-ai-a-health-or-medicine-question-safely": {
    title: "एआई से स्वास्थ्य या चिकित्सा संबंधी प्रश्न सुरक्षित रूप से पूछें",
    summary: "किसी दवा के लेबल या लक्षण को सरल शब्दों में समझने के लिए एआई हेल्पर का उपयोग करें, साथ ही हमेशा अपने डॉक्टर से जांच कराते रहें।",
    steps: [
      { title: "अपना AI हेल्पर ऐप खोलें", body: "अपने AI असिस्टेंट ऐप पर टैप करें या यहां GentleLearn पर आस्क पेज खोलें। उस बड़े बॉक्स को देखें जिस पर लिखा हो प्रश्न पूछें।" },
      { title: "सादे, रोज़मर्रा के शब्दों में पूछें", body: "स्पष्ट रूप से टाइप करें या बोलें, उदाहरण के लिए: एम्लोडिपाइन के सामान्य दुष्प्रभाव क्या हैं? या सरल शब्दों में बताएं कि उच्च रक्तचाप का क्या मतलब है।" },
      { title: "सरल व्याख्या को शांति से पढ़ें", body: "उत्तर पढ़ने में अपना समय लें। यदि कोई चिकित्सा शब्द अभी भी भ्रमित करने वाला लगता है, तो उसे और भी सरलता से समझाएं टाइप करें।" },
      { title: "हमेशा अपने डॉक्टर से पुष्टि करें", body: "एआई एक सहायक शब्दकोश है, कभी भी आपके डॉक्टर का विकल्प नहीं। पहले अपने डॉक्टर से पूछे बिना कभी भी कोई टैबलेट शुरू, बंद या बदलें नहीं।" },
    ],
  },
  "ask-ai-to-explain-a-long-bank-letter-or-bill": {
    title: "एआई से किसी लंबे बैंक पत्र या बिल को समझाने के लिए कहें",
    summary: "भ्रमित करने वाले बिजली बिल, बैंक नोटिस, या बीमा पत्रों को तीन स्पष्ट वाक्यों में बदलें।",
    steps: [
      { title: "भ्रमित करने वाले संदेश को कॉपी करें", body: "अपने बैंक या बिजली बोर्ड से आए लंबे एसएमएस या ईमेल पर अपनी उंगली दबाकर रखें, फिर कॉपी पर टैप करें।" },
      { title: "सबसे पहले प्राइवेट नंबर छुपाएं", body: "चिपकाने से पहले, अपना पूरा बैंक खाता नंबर, आधार नंबर या पासवर्ड हटा दें ताकि आपकी निजी जानकारी केवल आपके पास रहे।" },
      { title: "एआई से इसे संक्षेप में प्रस्तुत करने के लिए कहें", body: "टेक्स्ट को अपने एआई हेल्पर में पेस्ट करें और टाइप करें: इस पत्र को मुझे 3 छोटे, सरल वाक्यों में समझाएं और मुझे बताएं कि क्या मुझे कुछ करने की ज़रूरत है।" },
      { title: "भुगतान करने से पहले परिवार से जांच लें", body: "यदि पत्र पैसे या तत्काल कार्रवाई के लिए कहता है, तो भुगतान करने से पहले आधिकारिक बिल की दोबारा जांच करें या परिवार के किसी विश्वसनीय सदस्य से पूछें।" },
    ],
  },
  "spot-fake-ai-voices-and-scam-videos": {
    title: "नकली एआई आवाजों और घोटाले वाले वीडियो का पता लगाएं",
    summary: "जब कोई फ़ोन कॉल या वीडियो ऐसा लगे कि कोई रिश्तेदार मुसीबत में है या कोई प्रसिद्ध व्यक्ति पैसे देने का वादा कर रहा है, तो अपनी सुरक्षा करें।",
    steps: [
      { title: "जब कोई कॉल घबराहट पैदा करे तो रुकें", body: "स्कैमर्स अब कुछ सेकंड के लिए किसी रिश्तेदार की आवाज कॉपी करने के लिए एआई टूल का उपयोग करते हैं और दावा करते हैं कि वे आपात स्थिति में हैं और उन्हें तुरंत पैसे की जरूरत है।" },
      { title: "फोन रखिए और उनके असली नंबर पर कॉल कीजिए", body: "उस कॉल पर बहस न करें और न ही पैसे भेजें। फ़ोन रखें, अपने सहेजे गए संपर्क खोलें, और अपने रिश्तेदार को सीधे उनके नियमित फ़ोन नंबर पर कॉल करें।" },
      { title: "सेलिब्रिटी निवेश वीडियो पर अविश्वास करें", body: "यदि आप व्हाट्सएप या यूट्यूब पर किसी प्रसिद्ध डॉक्टर, अभिनेता या नेता का गारंटीशुदा लाभ का वादा करने वाला वीडियो देखते हैं, तो इसे नकली मानें-एआई चेहरों और आवाजों की नकल कर सकता है।" },
      { title: "एक पारिवारिक कोड वर्ड पर सहमत हों", body: "अपने बच्चों या जीवनसाथी के साथ एक सरल गुप्त शब्द चुनें जिसे केवल आपका परिवार जानता है, ताकि आप हमेशा किसी वास्तविक आपात स्थिति की पुष्टि कर सकें।" },
    ],
  },
  "use-voice-typing-instead-of-small-keys": {
    title: "छोटी कुंजियों के बजाय ध्वनि टाइपिंग का उपयोग करें",
    summary: "स्वाभाविक रूप से अपनी भाषा में बोलें और अपने फ़ोन पर आपके लिए व्हाट्सएप संदेश टाइप करते हुए देखें।",
    steps: [
      { title: "कोई भी संदेश बॉक्स खोलें", body: "व्हाट्सएप या कोई भी चैट खोलें और सफेद टाइपिंग बार पर टैप करें ताकि ऑन-स्क्रीन कीबोर्ड नीचे दिखाई दे।" },
      { title: "छोटा माइक्रोफ़ोन आइकन ढूंढें", body: "अपने कीबोर्ड के दाईं ओर अक्षरों के ठीक ऊपर एक छोटे माइक्रोफ़ोन प्रतीक को देखें—हरे व्हाट्सएप वॉयस-नोट माइक को नहीं।" },
      { title: "टैप करें और धीरे से बोलें", body: "कीबोर्ड माइक्रोफ़ोन को एक बार टैप करें, घंटी या सुनने के संकेत की प्रतीक्षा करें, और अपनी सामान्य गति से स्पष्ट रूप से बोलें।" },
      { title: "पढ़ें और भेजें टैप करें", body: "अपने बोले गए शब्दों को स्क्रीन पर लिखित पाठ में बदलते हुए देखें। जब यह सही लगे, तो हरे भेजें तीर पर टैप करें।" },
    ],
  },
  "turn-on-do-not-disturb-at-night": {
    title: "रात में परेशान न करें चालू करें",
    summary: "देर रात की स्पैम कॉल और संदेश पिंग को शांत करें, जबकि अपने बच्चों या जीवनसाथी को कॉल करने दें।",
    steps: [
      { title: "सेटिंग्स खोलें और ध्वनि या मोड टैप करें", body: "अपने फ़ोन का सेटिंग ऐप खोलें और डू नॉट डिस्टर्ब (कभी-कभी ध्वनि और कंपन या फ़ोकस के अंदर) देखें।" },
      { title: "पसंदीदा संपर्कों से कॉल की अनुमति दें", body: "डू नॉट डिस्टर्ब के अंदर लोग या कॉल पर टैप करें और तारांकित संपर्क या पसंदीदा चुनें ताकि आपके परिवार की कॉल हमेशा जोर से बजती रहें।" },
      { title: "सोने का एक सौम्य समय निर्धारित करें", body: "शेड्यूल चालू करें और इसे रात 10:00 बजे से सुबह 7:00 बजे तक सेट करें ताकि आपका फ़ोन हर रात स्पैम को स्वचालित रूप से बंद कर दे।" },
      { title: "बिना किसी चिंता के शांति से सोएं", body: "स्पैम संदेश सुबह तक शांत रहते हैं, जबकि आपके प्रियजनों के अत्यावश्यक कॉल अभी भी आपको तुरंत जगा देते हैं।" },
    ],
  },
  "send-your-live-location-when-outside": {
    title: "बाहर होने पर अपना लाइव स्थान भेजें",
    summary: "एक घंटे के लिए व्हाट्सएप पर अपनी लाइव यात्रा साझा करें ताकि परिवार को पता चले कि आप सुरक्षित पहुंच गए हैं।",
    steps: [
      { title: "अपनी पारिवारिक व्हाट्सएप चैट खोलें", body: "व्हाट्सएप खोलें और अपने बेटे, बेटी या जीवनसाथी के साथ चैट पर टैप करें।" },
      { title: "पेपरक्लिप या प्लस आइकन टैप करें", body: "संदेश बॉक्स के बगल में नीचे, पेपरक्लिप (एंड्रॉइड) या प्लस चिह्न (आईफोन) पर टैप करें, फिर स्थान पर टैप करें।" },
      { title: "लाइव स्थान साझा करें चुनें", body: "लाइव स्थान साझा करें पर टैप करें, 1 घंटा चुनें और हरे भेजें बटन पर टैप करें।" },
      { title: "जब चाहें साझा करना बंद करें", body: "यह 1 घंटे के बाद स्वचालित रूप से बंद हो जाता है, या आप अपने सामने वाले दरवाजे से गुजरते ही चैट के अंदर साझा करना बंद करें पर टैप कर सकते हैं।" },
    ],
  },
  "free-up-phone-space-without-losing-photos": {
    title: "फ़ोटो खोए बिना फ़ोन स्थान खाली करें",
    summary: "जब आपका फ़ोन स्टोरेज फुल कहता है, तो आपकी व्यक्तिगत गैलरी को छुए बिना अग्रेषित व्हाट्सएप वीडियो साफ़ करें।",
    steps: [
      { title: "व्हाट्सएप सेटिंग्स खोलें", body: "व्हाट्सएप खोलें, तीन बिंदुओं (या नीचे दाईं ओर सेटिंग्स) पर टैप करें, और स्टोरेज और डेटा पर टैप करें।" },
      { title: "भंडारण प्रबंधित करें टैप करें", body: "सबसे ऊपर स्टोरेज प्रबंधित करें पर टैप करें. व्हाट्सएप आपको दिखाएगा कि कौन सी चैट और फॉरवर्ड किए गए वीडियो सबसे ज्यादा जगह ले रहे हैं।" },
      { title: "समीक्षा 5 एमबी से बड़ी", body: "भारी सुप्रभात वीडियो और फ़ॉरवर्ड देखने के लिए 5 एमबी से बड़ा टैप करें जिनकी अब आपको आवश्यकता नहीं है।" },
      { title: "केवल अग्रेषित को चुनें और हटाएँ", body: "जिन अग्रेषित वीडियो को आप नहीं चाहते, उन पर टिक करें और बिन आइकन पर टैप करें। आपके फ़ोन गैलरी में आपकी व्यक्तिगत पारिवारिक तस्वीरें पूरी तरह से अछूती रहती हैं।" },
    ],
  },
  "book-an-auto-or-cab-safely-on-your-phone": {
    title: "अपने फ़ोन पर सुरक्षित रूप से ऑटो या कैब बुक करें",
    summary: "अपना पिकअप स्थान निर्धारित करें, 4-अंकीय सवारी पिन जांचें, और अंदर जाने से पहले वाहन नंबर सत्यापित करें।",
    steps: [
      { title: "आप जहां जाना चाहते हैं वहां प्रवेश करें", body: "अपना कैब ऐप खोलें (जैसे उबर, ओला, या नम्मा यात्री), अपने वर्तमान पिकअप गेट की पुष्टि करें, और अपना गंतव्य टाइप करें।" },
      { title: "ऑटो या कैब चुनें और बुक पर टैप करें", body: "ऑटो या कार चुनें, स्क्रीन पर दिखाया गया किराया जांचें और बुक करें पर टैप करें। जब तक पास का कोई ड्राइवर मान जाए तब तक शांति से प्रतीक्षा करें।" },
      { title: "सबसे पहले वाहन की नंबर प्लेट का मिलान करें", body: "जब वाहन आए, तो उसकी नंबर प्लेट के अंतिम चार अंक देखें और सुनिश्चित करें कि वे आपके ऐप में दिखाए गए नंबर से मेल खाते हों।" },
      { title: "बैठने के बाद ही अपना 4 अंकों का पिन शेयर करें", body: "पहले अंदर कदम रखें, फिर ड्राइवर को अपनी स्क्रीन पर दिखाया गया 4 अंकों का पिन बताएं ताकि यात्रा सुरक्षित रूप से शुरू हो सके।" },
    ],
  },
  "check-any-upi-payment-before-entering-your-pin": {
    title: "अपना पिन दर्ज करने से पहले किसी भी यूपीआई भुगतान की जांच करें",
    summary: "यूपीआई का सुनहरा नियम याद रखें: आपका पिन केवल पैसे भेजने के लिए है, रिफंड या पुरस्कार प्राप्त करने के लिए नहीं।",
    steps: [
      { title: "जानिए UPI पिन का सुनहरा नियम", body: "आप अपना 4- या 6-अंकीय UPI पिन केवल तभी दर्ज करें जब आपके बैंक खाते से पैसा निकल रहा हो। आप पैसे प्राप्त करने के लिए कभी भी पिन दर्ज नहीं करते हैं।" },
      { title: "भुगतान स्क्रीन के शीर्ष पर पढ़ें", body: "अपना पिन टाइप करने से पहले, स्क्रीन के शीर्ष पर देखें: प्राप्तकर्ता का वास्तविक नाम और सटीक रुपये की राशि जांचें।" },
      { title: "अप्रत्याशित संग्रह अनुरोधों को अस्वीकार करें", body: "यदि ओएलएक्स पर कोई अजनबी, कूरियर सपोर्ट, या इनामी कॉलर आपको भुगतान लिंक भेजकर रिफंड पाने के लिए अपना पिन दर्ज करने के लिए कहता है, तो तुरंत अस्वीकार करें पर टैप करें।" },
      { title: "बाद में अपना बैंक एसएमएस जांचें", body: "दुकानदार को भुगतान करने के बाद, हरे टिक के लिए दो सेकंड प्रतीक्षा करें और यह सुनिश्चित करने के लिए अपने बैंक एसएमएस की जांच करें कि सही राशि का भुगतान किया गया है।" },
    ],
  },
  "save-emergency-contacts-on-your-lock-screen": {
    title: "अपनी लॉक स्क्रीन पर आपातकालीन संपर्क सहेजें",
    summary: "अपने परिवार का फ़ोन नंबर और रक्त समूह अपनी लॉक स्क्रीन पर रखें ताकि मददगार आपके फ़ोन को अनलॉक किए बिना उन तक पहुंच सकें।",
    steps: [
      { title: "सेटिंग्स खोलें और इमरजेंसी खोजें", body: "अपने फ़ोन का सेटिंग ऐप खोलें, शीर्ष पर खोज बार पर टैप करें और आपातकालीन जानकारी या मेडिकल आईडी टाइप करें।" },
      { title: "अपना रक्त समूह और एलर्जी जोड़ें", body: "जानकारी संपादित करें पर टैप करें और अपना नाम, रक्त समूह और कोई भी नियमित दवा या एलर्जी भरें।" },
      { title: "दो पारिवारिक आपातकालीन संपर्क जोड़ें", body: "संपर्क जोड़ें पर टैप करें और अपने सहेजे गए संपर्कों में से अपना जीवनसाथी, बेटा या बेटी चुनें।" },
      { title: "इसे अपनी लॉक स्क्रीन से जांचें", body: "अपना फ़ोन लॉक करें, स्क्रीन चालू करें, और सबसे नीचे आपातकालीन टैप करें—आपके पारिवारिक संपर्कों को अब आपके पासकोड की आवश्यकता के बिना एक टैप में कॉल किया जा सकता है।" },
    ],
  },
};

const emptyPack: LessonPack = {};

export const lessonTranslations: Record<Locale, LessonPack> = {
  en: emptyPack,
  hi: hiLessons,
  bn: bnLessons,
  ta: taLessons,
  te: teLessons,
  mr: mrLessons,
  gu: guLessons,
  kn: knLessons,
  ml: mlLessons,
  pa: paLessons,
};
