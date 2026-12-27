import { ANDROID_APPS } from '../data/apps';
import { VikuApiResponse, VikuContact } from '../types/viku';
import { matchFastCommand } from './fastCommands';
import { getNativeBridge } from './nativeBridge';

const JOKES = [
  'Teacher: "Homework kyun nahi kiya?" Pappu: "Sir, light nahi thi." Teacher: "Toh mombatti jala lete?" Pappu: "Matchis nahi thi." Teacher: "Kyun?" Pappu: "Mandir me thi!"',
  'Ek banda doctor ke paas gaya: "Doctor saab, mujhe bhoolne ki bimari ho gayi hai." Doctor: "Kab se?" Banda: "Kab se kya?"',
  'Dost: "Bhai tu hamesha khush kaise rehta hai?" Main: "Tension lene ka nahi, bas chai peene ka aur Viku se kaam karwane ka."',
  'Wife: "Suno, aaj kya khaoge?" Husband: "Jo tum khushi se bana do." Wife: "Theek hai, bahar se mangwa lo."',
];

const SHAYARI = [
  'Waqt ne bhi kya khoob khel khela hai, jo kal mushkil tha wahi aaj honsla ban gaya.',
  'Sitaaron se aage jahan aur bhi hain, abhi manzil ke imtehaan aur bhi hain.',
  'Khud par bharosa rakho, andheri raat ke baad subah hamesha aati hai.',
];

const MOTIVATION = [
  'Chhote steps bhi roz lo, to bada result pakka milta hai. Aaj ka focus ek kaam par rakho!',
  'Tum jitna sochte ho usse kahin zyada capable ho. Bas start karo, baaki raasta banta jayega.',
  'Har expert kabhi beginner tha. Consistency hi asli superpower hai!',
];

const EXTRA_APPS: Array<{ id: string; aliases: string[]; name: string; url: string }> = [
  { id: 'telegram', aliases: ['telegram'], name: 'Telegram', url: 'https://t.me' },
  { id: 'snapchat', aliases: ['snapchat', 'snap'], name: 'Snapchat', url: 'https://www.snapchat.com' },
  { id: 'facebook', aliases: ['facebook', 'fb'], name: 'Facebook', url: 'https://www.facebook.com' },
  { id: 'twitter', aliases: ['twitter', 'x app'], name: 'X', url: 'https://x.com' },
  { id: 'netflix', aliases: ['netflix'], name: 'Netflix', url: 'https://www.netflix.com' },
  { id: 'amazon', aliases: ['amazon'], name: 'Amazon', url: 'https://www.amazon.in' },
  { id: 'flipkart', aliases: ['flipkart'], name: 'Flipkart', url: 'https://www.flipkart.com' },
  { id: 'swiggy', aliases: ['swiggy'], name: 'Swiggy', url: 'https://www.swiggy.com' },
  { id: 'zomato', aliases: ['zomato'], name: 'Zomato', url: 'https://www.zomato.com' },
  { id: 'paytm', aliases: ['paytm'], name: 'Paytm', url: 'https://paytm.com' },
  { id: 'phonepe', aliases: ['phonepe', 'phone pe'], name: 'PhonePe', url: 'https://www.phonepe.com' },
  { id: 'gpay', aliases: ['gpay', 'google pay'], name: 'Google Pay', url: 'https://pay.google.com' },
];

function pickRandom(list: string[]) {
  return list[Math.floor(Math.random() * list.length)];
}

function tryEvalMath(text: string): string | null {
  const normalized = text
    .toLowerCase()
    .replace(/\b(?:plus|jod|add)\b/g, '+')
    .replace(/\b(?:minus|ghatao|subtract)\b/g, '-')
    .replace(/\b(?:multiply|into|guna|times|x)\b/g, '*')
    .replace(/\b(?:divide|divided by|bhag)\b/g, '/')
    .replace(/\b(?:ka|of)\s+(\d+(?:\.\d+)?)\s*(?:%|percent|pratishat)\b/g, '*$1/100')
    .replace(/(\d+(?:\.\d+)?)\s*(?:%|percent|pratishat)\s*(?:of|ka)\s*(\d+(?:\.\d+)?)/g, '($1/100)*$2')
    .replace(/[^0-9+\-*/().\s]/g, '')
    .trim();

  if (!/[+\-*/]/.test(normalized) || !/\d/.test(normalized)) return null;
  if (!/^[0-9+\-*/().\s]+$/.test(normalized)) return null;
  try {
    // Safe arithmetic-only expression evaluation
    const val = Function(`"use strict"; return (${normalized});`)() as number;
    if (typeof val === 'number' && Number.isFinite(val)) {
      const formatted = Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.00$/, '');
      return formatted;
    }
  } catch {
    return null;
  }
  return null;
}

function replyOf(text: string, summary?: string): VikuApiResponse {
  return {
    reply: text,
    speakText: text,
    actions: summary ? [{ name: 'none', args: {}, summary }] : [],
  };
}

export function runLocalAssistant(
  rawText: string,
  contacts: VikuContact[],
  language: 'Hinglish' | 'Hindi' | 'English'
): VikuApiResponse {
  const native = getNativeBridge();
  const isEn = language === 'English';

  // 1. Check fast device commands first (calls, music, apps, toggles, levels, timer)
  const fast = matchFastCommand(rawText, contacts, language);
  if (fast) {
    // If fastCommand returned "not saved yet" for a call, check real Android phone Contacts!
    const callAct = fast.actions[0];
    if (callAct?.name === 'make_call' && !callAct.args.number && native?.findContact) {
      const target = String(callAct.args.contact || '');
      const foundNumber = native.findContact(target);
      if (foundNumber) {
        const cleanPhone = foundNumber.replace(/[^\d+]/g, '');
        const msg = isEn ? `Calling ${target} now.` : `Haan, ${target} ko call laga rahi hoon.`;
        return {
          reply: msg,
          speakText: msg,
          actions: [
            {
              name: 'make_call',
              args: { contact: target, number: cleanPhone },
              launchUrl: `tel:${cleanPhone}`,
              launchLabel: `Call ${target}`,
              summary: `Calling ${target}`,
            },
          ],
        };
      }
    }
    return fast;
  }

  const cleaned = rawText
    .toLowerCase()
    .replace(/\b(?:hey|hi|ok|okay|hello|sun|suno|oye)?\s*(?:viku|vicku|viko|veku|biku|weku)\b[,:\s]*/gi, '')
    .trim();

  if (!cleaned) {
    return replyOf(isEn ? 'Yes, how can I help?' : 'Haan, bolo! Main sun rahi hoon.');
  }

  // 2. Extra Indian/global apps & direct open by bare app name ("instagram", "youtube", "whatsapp")
  const hasOpenIntent =
    /\b(?:open|launch|khol|kholo|chala|chalao|start)\b/i.test(cleaned) ||
    cleaned.split(/\s+/).length <= 2;

  if (hasOpenIntent) {
    for (const app of ANDROID_APPS) {
      if (cleaned === app.id || cleaned === app.name.toLowerCase() || (/\b(open|khol|kholo|chala|start)\b/i.test(cleaned) && (cleaned.includes(app.id) || cleaned.includes(app.name.toLowerCase())))) {
        const msg = isEn ? `Opening ${app.name}.` : `Haan, ${app.name} khol rahi hoon.`;
        return {
          reply: msg,
          speakText: msg,
          actions: [
            {
              name: 'open_app',
              args: { appId: app.id, appName: app.name },
              launchUrl: app.webUrl || undefined,
              launchLabel: app.webUrl ? `Open ${app.name}` : undefined,
              summary: `Opened ${app.name}`,
            },
          ],
        };
      }
    }
    for (const ex of EXTRA_APPS) {
      if (ex.aliases.some((a) => cleaned.includes(a))) {
        const msg = isEn ? `Opening ${ex.name}.` : `Haan, ${ex.name} khol rahi hoon.`;
        return {
          reply: msg,
          speakText: msg,
          actions: [
            {
              name: 'open_app',
              args: { appId: ex.id, appName: ex.name },
              launchUrl: ex.url,
              launchLabel: `Open ${ex.name}`,
              summary: `Opened ${ex.name}`,
            },
          ],
        };
      }
    }
  }

  // 3. Alarm ("subah 7 baje ka alarm", "alarm 6:30")
  const alarmMatch =
    cleaned.match(/(?:alarm.*?(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje)?)|(?:(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje).*?alarm)/i);
  if (alarmMatch) {
    let hour = Number(alarmMatch[1] || alarmMatch[4] || 7);
    const minute = Number(alarmMatch[2] || alarmMatch[5] || 0);
    const ampm = (alarmMatch[3] || alarmMatch[6] || '').toLowerCase();
    if (/shaam|raat|pm/i.test(cleaned) && hour < 12) hour += 12;
    if ((/subah|am/i.test(cleaned) || ampm === 'am') && hour === 12) hour = 0;
    const hh = String(Math.max(0, Math.min(23, hour))).padStart(2, '0');
    const mm = String(Math.max(0, Math.min(59, minute))).padStart(2, '0');
    const msg = isEn ? `Alarm set for ${hh}:${mm}.` : `Ho gaya, ${hh}:${mm} ka alarm laga diya hai.`;
    return {
      reply: msg,
      speakText: msg,
      actions: [
        {
          name: 'set_alarm',
          args: { time: `${hh}:${mm}`, label: 'Viku Alarm' },
          summary: `Alarm ${hh}:${mm}`,
        },
      ],
    };
  }

  // 4. Relative volume / brightness ("awaaz badhao", "volume kam karo", "mute", "full volume")
  if (/\b(?:volume|awaaz|awaz|sound)\b/i.test(cleaned)) {
    const val = /\b(?:mute|zero|silent|band)\b/i.test(cleaned)
      ? 0
      : /\b(?:full|max|100|sabse tez)\b/i.test(cleaned)
      ? 100
      : /\b(?:kam|low|down|dheere|chhota|ghatao)\b/i.test(cleaned)
      ? 30
      : /\b(?:badha|badhao|up|high|tez|zyada)\b/i.test(cleaned)
      ? 85
      : null;
    if (val !== null) {
      const msg = isEn ? `Volume set to ${val}%.` : `Volume ${val}% kar diya hai.`;
      return {
        reply: msg,
        speakText: msg,
        actions: [{ name: 'adjust_level', args: { target: 'volume', value: val }, summary: `Volume ${val}%` }],
      };
    }
  }
  if (/\b(?:brightness|roshni|light)\b/i.test(cleaned)) {
    const val = /\b(?:full|max|100|zyada|badha|badhao|up|high)\b/i.test(cleaned)
      ? 90
      : /\b(?:kam|low|down|dim|ghatao)\b/i.test(cleaned)
      ? 25
      : null;
    if (val !== null) {
      const msg = isEn ? `Brightness set to ${val}%.` : `Brightness ${val}% kar di hai.`;
      return {
        reply: msg,
        speakText: msg,
        actions: [{ name: 'adjust_level', args: { target: 'brightness', value: val }, summary: `Brightness ${val}%` }],
      };
    }
  }

  // 5. WhatsApp message ("whatsapp par Rahul ko hi bhejo" / "send hi to Rahul")
  const waMatch =
    cleaned.match(/(?:whatsapp|message|msg)\s*(?:par|pe|to)?\s+([a-z]+)\s+(?:ko\s+)?(.+?)\s*(?:bhej|bhejo|send)?$/i) ||
    cleaned.match(/([a-z]+)\s+ko\s+(?:whatsapp|message|msg)\s*(?:bhej|bhejo|karo)?\s*(.*)$/i);
  if (waMatch && /\b(?:whatsapp|message|msg|bhej|bhejo)\b/i.test(cleaned)) {
    const targetName = (waMatch[1] || '').trim();
    const messageBody = (waMatch[2] || 'Hi').replace(/\b(bhej|bhejo|send|kr|kar|karo|do)\b/gi, '').trim() || 'Hi';
    const localContact = contacts.find((c) => c.name.toLowerCase().includes(targetName));
    const phone = localContact?.phone || native?.findContact?.(targetName) || '';
    const digits = phone.replace(/[^\d]/g, '');
    const waDigits = digits.length === 10 ? `91${digits}` : digits;
    const launchUrl = waDigits
      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(messageBody)}`
      : `https://wa.me/?text=${encodeURIComponent(messageBody)}`;
    const msg = isEn
      ? `Opening WhatsApp message for ${targetName}.`
      : `WhatsApp par ${targetName} ke liye message ready hai.`;
    return {
      reply: msg,
      speakText: msg,
      actions: [
        {
          name: 'send_message',
          args: { contact: targetName, message: messageBody },
          launchUrl,
          launchLabel: 'Send on WhatsApp',
          summary: `Message to ${targetName}`,
        },
      ],
    };
  }

  // 6. Take note ("note likho ...")
  const noteMatch = cleaned.match(/^(?:note|yaad)\s*(?:likh|likho|save|rakh|rakho|banao|add)?\s*(.+)$/i);
  if (noteMatch && noteMatch[1].trim().length >= 2) {
    const content = noteMatch[1].trim();
    const msg = isEn ? `Saved note: "${content}".` : `Note save kar diya: "${content}".`;
    return {
      reply: msg,
      speakText: msg,
      actions: [{ name: 'take_note', args: { title: content.slice(0, 28), content }, summary: 'Note saved' }],
    };
  }

  // 7. Battery percentage
  if (/\b(?:battery|charge|charging|percent)\b/i.test(cleaned)) {
    const pct = native?.getBatteryPercent?.();
    if (typeof pct === 'number' && pct >= 0) {
      const msg = isEn ? `Your battery is at ${pct} percent.` : `Aapke phone ki battery abhi ${pct} percent hai.`;
      return replyOf(msg, `Battery ${pct}%`);
    }
    return replyOf(isEn ? 'Battery status is available in Controls.' : 'Battery status upar status bar aur Controls me dikh jayega.');
  }

  // 8. Time / Date / Day
  if (/\b(?:time|samay|waqt|kitne\s*baje|kya\s*baja)\b/i.test(cleaned)) {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
    return replyOf(isEn ? `It's ${timeStr}.` : `Abhi ${timeStr} ho rahe hain.`);
  }
  if (/\b(?:date|tareekh|tarikh|din|day|aaj\s*kya\s*hai)\b/i.test(cleaned)) {
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return replyOf(isEn ? `Today is ${dateStr}.` : `Aaj ${dateStr} hai.`);
  }

  // 9. Quick Math
  const mathAns = tryEvalMath(cleaned);
  if (mathAns !== null) {
    return replyOf(isEn ? `The answer is ${mathAns}.` : `Iska jawab ${mathAns} hai.`);
  }

  // 10. YouTube explicit search ("youtube pe ... chalao / search")
  const ytMatch = cleaned.match(/youtube\s*(?:par|pe|mein|me|on)?\s+(.+)/i);
  if (ytMatch) {
    const q = ytMatch[1].replace(/\b(search|chalao|chala|dikhao|play|karo|kr|video)\b/gi, '').trim();
    if (q.length >= 2) {
      const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
      const msg = isEn ? `Searching "${q}" on YouTube.` : `YouTube par "${q}" chala rahi hoon.`;
      return {
        reply: msg,
        speakText: msg,
        actions: [{ name: 'search_web', args: { query: q, platform: 'youtube' }, launchUrl: url, launchLabel: 'Open YouTube', summary: `YouTube: ${q}` }],
      };
    }
  }

  // 11. Maps navigation ("maps pe ... rasta / directions")
  const mapsMatch = cleaned.match(/(?:maps?|rasta|directions?|navigate)\s*(?:par|pe|to|for)?\s+(.+)/i);
  if (mapsMatch && /\b(?:maps?|rasta|directions?|navigate|kahan)\b/i.test(cleaned)) {
    const place = mapsMatch[1].replace(/\b(ka|ki|ke|dikhao|batao|rasta|route)\b/gi, '').trim();
    if (place.length >= 2) {
      const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
      const msg = isEn ? `Opening directions to ${place}.` : `Maps par ${place} ka rasta khol rahi hoon.`;
      return {
        reply: msg,
        speakText: msg,
        actions: [{ name: 'search_web', args: { query: place, platform: 'maps' }, launchUrl: url, launchLabel: 'Open Maps', summary: `Maps: ${place}` }],
      };
    }
  }

  // 12. Explicit Google search ONLY when user actually asks to search / google!
  const explicitSearch = cleaned.match(/^(?:google|search)\s*(?:par|pe|karo|kr|for|about)?\s+(.+)/i) ||
    cleaned.match(/^(.+?)\s+(?:google|search)\s*(?:par|pe)?\s*(?:karo|kr|kar)?$/i);
  if (explicitSearch && explicitSearch[1].trim().length >= 2) {
    const q = explicitSearch[1].trim();
    const url = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
    const msg = isEn ? `Searching "${q}" on Google.` : `Google par "${q}" search kar rahi hoon.`;
    return {
      reply: msg,
      speakText: msg,
      actions: [{ name: 'search_web', args: { query: q, platform: 'google' }, launchUrl: url, launchLabel: 'Open Google', summary: `Google: ${q}` }],
    };
  }

  // 13. Natural Siri-style Hinglish conversation (NO unwanted Google redirect!)
  if (/^(?:hi|hello|hey|namaste|salam|yo|helo)\b/i.test(cleaned)) {
    return replyOf(isEn ? 'Hey! What can I do for you?' : 'Hey! Batao, aaj kya help karoon?');
  }
  if (/\b(?:kaise\s*ho|kya\s*haal|how\s*are\s*you|theek\s*ho)\b/i.test(cleaned)) {
    return replyOf(isEn ? "I'm doing great and ready to help! How are you?" : 'Main bilkul badiya hoon! Tum batao, kya kaam hai?');
  }
  if (/\b(?:good\s*morning|suprabhat)\b/i.test(cleaned)) {
    return replyOf(isEn ? 'Good morning! Have an awesome day ahead.' : 'Good morning! Aaj ka din shandar ho tumhara.');
  }
  if (/\b(?:good\s*night|shubh\s*ratri)\b/i.test(cleaned)) {
    return replyOf(isEn ? 'Good night! Sleep well.' : 'Good night! Achhe se so jana, main hoon agar kuch chahiye ho.');
  }
  if (/\b(?:thank|thanks|shukriya|dhanyawad|thx)\b/i.test(cleaned)) {
    return replyOf(isEn ? 'Anytime! Happy to help.' : 'Arre koi baat nahi! Kabhi bhi bolo.');
  }
  if (/\b(?:tum\s*kaun|who\s*are\s*you|apna\s*naam|what\s*is\s*your\s*name)\b/i.test(cleaned)) {
    return replyOf(isEn ? "I'm Viku, your personal voice assistant." : 'Main Viku hoon — tumhari personal voice assistant. Apps kholo, call lagao, songs bajao ya bas baat karo!');
  }
  if (/\b(?:i\s*love\s*you|love\s*u|pyaar)\b/i.test(cleaned)) {
    return replyOf(isEn ? 'Aww, you are sweet! Always here for you.' : 'Aww, thanks! Main hamesha tumhari help ke liye ready hoon.');
  }
  if (/\b(?:joke|chutkula|hasao|funny)\b/i.test(cleaned)) {
    return replyOf(pickRandom(JOKES));
  }
  if (/\b(?:shayari|sher|poetry)\b/i.test(cleaned)) {
    return replyOf(pickRandom(SHAYARI));
  }
  if (/\b(?:motivat|inspire|himmat|sad|udaas|boring|bore)\b/i.test(cleaned)) {
    return replyOf(pickRandom(MOTIVATION));
  }
  if (/\b(?:coin|toss|head|tail)\b/i.test(cleaned)) {
    const res = Math.random() > 0.5 ? 'Heads' : 'Tails';
    return replyOf(isEn ? `It's ${res}!` : `Toss ka result: ${res}!`);
  }
  if (/\b(?:dice|ludo|roll)\b/i.test(cleaned)) {
    const res = Math.floor(Math.random() * 6) + 1;
    return replyOf(isEn ? `You rolled a ${res}.` : `Dice par ${res} aaya hai!`);
  }
  if (/\b(?:bye|goodbye|alvida|tata)\b/i.test(cleaned)) {
    return replyOf(isEn ? 'Bye! Call me anytime.' : 'Bye! Jab zaroorat ho, Hey Viku bol dena.');
  }
  if (/^(?:ok|okay|theek|accha|achha|hmm|haan|han|nice|cool|good|great|super|awesome)$/i.test(cleaned)) {
    return replyOf(isEn ? 'Got it! Anything else?' : 'Theek hai! Aur kuch karna hai?');
  }

  // 14. Helpful response WITHOUT hijacking the screen to Google!
  return {
    reply: isEn
      ? `I heard "${rawText}". Try asking me to open an app, call someone, play a song, set a timer/alarm, check battery, or say "Google search ${rawText}".`
      : `Maine suna "${rawText}". Aap app kholne, call lagane, song chalane, alarm/timer, math, joke ya time pooch sakte ho — aur web search ke liye bolo "Google par ${rawText}".`,
    speakText: isEn
      ? `I heard you, say Google search ${rawText} if you want web results.`
      : `Maine suna. Web search chahiye to bolo Google search ${rawText}.`,
    actions: [
      {
        name: 'none',
        args: { query: rawText },
        launchUrl: `https://www.google.com/search?q=${encodeURIComponent(rawText)}`,
        launchLabel: 'Search on Google',
        summary: 'Tap if you want Google',
      },
    ],
  };
}
