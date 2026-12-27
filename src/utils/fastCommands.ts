import { ANDROID_APPS } from '../data/apps';
import { SettingKey, VikuApiResponse, VikuContact } from '../types/viku';

export function matchFastCommand(
  rawText: string,
  contacts: VikuContact[],
  language: 'Hinglish' | 'Hindi' | 'English'
): VikuApiResponse | null {
  const cleaned = rawText
    .toLowerCase()
    .replace(/\b(?:hey|hi|ok|okay|hello|sun|suno|oye)\s*(?:viku|vicku|viko|veku|biku)\b/gi, '')
    .trim();

  if (!cleaned) return null;

  // 1. Instant call by saved contact name or raw digits
  const callMatch =
    cleaned.match(/^(?:call|dial|phone\s*laga(?:o)?|call\s*kr|call\s*karo?)\s+(.+)$/i) ||
    cleaned.match(/^(.+?)\s+(?:ko\s*)?(?:call|phone)\s*(?:kr|kar|karo|laga|lagao|milao)?$/i);

  if (callMatch && !/status|check|battery|setting/i.test(cleaned)) {
    const rawTarget = callMatch[1].replace(/\b(ko|please|pls|abhi|jaldi)\b/gi, '').trim();
    if (rawTarget.length >= 2) {
      const digits = rawTarget.replace(/[^\d+]/g, '');
      const matched =
        contacts.find((c) => c.name.toLowerCase() === rawTarget) ||
        contacts.find(
          (c) =>
            c.name.toLowerCase().includes(rawTarget) ||
            rawTarget.includes(c.name.toLowerCase())
        );

      if (matched) {
        const cleanPhone = matched.phone.replace(/[^\d+]/g, '');
        return {
          reply: language === 'English' ? `Sure, calling ${matched.name} now.` : `Haan, ${matched.name} ko call laga rahi hoon.`,
          speakText: language === 'English' ? `Sure, calling ${matched.name} now.` : `Haan, ${matched.name} ko call laga rahi hoon.`,
          actions: [
            {
              name: 'make_call',
              args: { contact: matched.name, number: cleanPhone },
              launchUrl: `tel:${cleanPhone}`,
              launchLabel: `Call ${matched.name}`,
              summary: `Calling ${matched.name}`,
            },
          ],
        };
      }

      if (digits.length >= 7) {
        return {
          reply: language === 'English' ? `Calling ${digits}.` : `Theek hai, ${digits} par call laga rahi hoon.`,
          speakText: language === 'English' ? `Calling ${digits}.` : `Theek hai, ${digits} par call laga rahi hoon.`,
          actions: [
            {
              name: 'make_call',
              args: { contact: digits, number: digits },
              launchUrl: `tel:${digits}`,
              launchLabel: `Call ${digits}`,
              summary: `Calling ${digits}`,
            },
          ],
        };
      }

      return {
        reply:
          language === 'English'
            ? `I don't have ${rawTarget}'s number yet. Add it in Controls.`
            : `${rawTarget} ka number abhi saved nahi hai. Controls mein add kar do na.`,
        speakText:
          language === 'English'
            ? `I don't have ${rawTarget}'s number yet. Add it in Controls.`
            : `${rawTarget} ka number abhi saved nahi hai. Controls mein add kar do na.`,
        actions: [
          {
            name: 'make_call',
            args: { contact: rawTarget },
            summary: `Add number for ${rawTarget}`,
          },
        ],
      };
    }
  }

  // 2. Instant Music control ("song chala", "gana bajao", "pause song", "next song")
  if (/(?:pause|stop|band)\s*(?:song|music|gana|gaana)|(?:song|music|gana|gaana)\s*(?:pause|stop|band|roko)/i.test(cleaned)) {
    return {
      reply: language === 'English' ? 'Okay, paused.' : 'Okay, music pause kar diya.',
      speakText: language === 'English' ? 'Okay, paused.' : 'Okay, music pause kar diya.',
      actions: [{ name: 'play_music', args: { action: 'pause' }, summary: 'Music paused' }],
    };
  }

  if (/(?:next|agla|dusra)\s*(?:song|music|track|gana|gaana)/i.test(cleaned)) {
    return {
      reply: language === 'English' ? 'Sure, next track.' : 'Bilkul, agla track suno.',
      speakText: language === 'English' ? 'Sure, next track.' : 'Bilkul, agla track suno.',
      actions: [{ name: 'play_music', args: { action: 'next' }, summary: 'Next song' }],
    };
  }

  const playSongMatch = cleaned.match(/^(?:play|chala(?:o)?|baja(?:o)?)\s*(?:a\s*)?(?:song|music|gana|gaana)?\s*(.*)$/i) ||
    cleaned.match(/^(.+?)\s*(?:song|music|gana|gaana)\s*(?:play|chala|chalao|baja|bajao|laga|lagao)?$/i);

  if (
    playSongMatch &&
    /(?:song|music|gana|gaana|play|chala|baja)/i.test(cleaned) &&
    !/youtube|spotify\s*open|open\s*spotify|app/i.test(cleaned)
  ) {
    const q = (playSongMatch[1] || '')
      .replace(/\b(song|music|gana|gaana|play|chala|chalao|baja|bajao|ek|koi|accha|kr|kar|karo|par|pe)\b/gi, '')
      .trim();
    const label = q || 'Chill Mix';
    return {
      reply: language === 'English' ? `Playing ${label} for you.` : `Haan, ${label} laga diya hai.`,
      speakText: language === 'English' ? `Playing ${label} for you.` : `Haan, ${label} laga diya hai.`,
      actions: [
        {
          name: 'play_music',
          args: { action: 'play', query: label },
          launchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(q ? `${q} song` : 'trending hindi songs')}`,
          launchLabel: 'Open on YouTube',
          summary: `Playing ${label}`,
        },
      ],
    };
  }

  // 3. Instant App Open ("youtube open kr", "open whatsapp")
  const openVerb = /\b(?:open|launch|khol|kholo|chala|chalao|start)\b/i.test(cleaned);
  if (openVerb) {
    for (const app of ANDROID_APPS) {
      if (cleaned.includes(app.id) || cleaned.includes(app.name.toLowerCase())) {
        return {
          reply: language === 'English' ? `Opening ${app.name}.` : `Haan, ${app.name} khol rahi hoon.`,
          speakText: language === 'English' ? `Opening ${app.name}.` : `Haan, ${app.name} khol rahi hoon.`,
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
  }

  // 4. Instant Device Toggles
  const settingMap: Array<{ key: SettingKey; pattern: RegExp; label: string }> = [
    { key: 'torch', pattern: /\b(?:torch|flashlight|flash|light)\b/i, label: 'Torch' },
    { key: 'wifi', pattern: /\b(?:wi-?fi|wifi)\b/i, label: 'Wi-Fi' },
    { key: 'bluetooth', pattern: /\b(?:bluetooth|bt)\b/i, label: 'Bluetooth' },
    { key: 'dnd', pattern: /\b(?:dnd|do not disturb)\b/i, label: 'DND' },
    { key: 'airplane', pattern: /\b(?:airplane|flight mode)\b/i, label: 'Airplane mode' },
    { key: 'hotspot', pattern: /\bhotspot\b/i, label: 'Hotspot' },
    { key: 'location', pattern: /\b(?:location|gps)\b/i, label: 'Location' },
    { key: 'saver', pattern: /\b(?:battery saver|power saver)\b/i, label: 'Battery saver' },
  ];

  const turnOn = /\b(?:on|enable|start|chalu|jalao|jalo)\b/i.test(cleaned);
  const turnOff = /\b(?:off|disable|stop|band|bujhao|mute)\b/i.test(cleaned);

  if (turnOn || turnOff) {
    for (const s of settingMap) {
      if (s.pattern.test(cleaned)) {
        const enabled = turnOn && !turnOff;
        return {
          reply:
            language === 'English'
              ? `Done, ${s.label} is ${enabled ? 'on' : 'off'}.`
              : `Ho gaya, ${s.label} ${enabled ? 'on' : 'off'} kar diya hai.`,
          speakText:
            language === 'English'
              ? `Done, ${s.label} is ${enabled ? 'on' : 'off'}.`
              : `Ho gaya, ${s.label} ${enabled ? 'on' : 'off'} kar diya hai.`,
          actions: [
            {
              name: 'toggle_setting',
              args: { setting: s.key, enabled },
              summary: `${s.label} ${enabled ? 'ON' : 'OFF'}`,
            },
          ],
        };
      }
    }
  }

  // 5. Instant Brightness / Volume level
  const levelMatch = cleaned.match(/\b(brightness|volume|awaaz|sound)\b.*?(\d{1,3})/);
  if (levelMatch) {
    const target = levelMatch[1] === 'brightness' ? 'brightness' : 'volume';
    const val = Math.max(0, Math.min(100, Number(levelMatch[2])));
    const label = target === 'brightness' ? 'Brightness' : 'Volume';
    return {
      reply: language === 'English' ? `Okay, ${label} is now ${val}%.` : `Theek hai, ${label} ${val}% par set hai.`,
      speakText: language === 'English' ? `Okay, ${label} is now ${val} percent.` : `Theek hai, ${label} ${val} percent par set hai.`,
      actions: [
        {
          name: 'adjust_level',
          args: { target, value: val },
          summary: `${label} ${val}%`,
        },
      ],
    };
  }

  // 6. Instant Timer ("5 min timer", "30 second timer")
  const timerMatch = cleaned.match(/(\d+)\s*(?:min|minute|minutes|sec|second|seconds).*timer|timer.*?(\d+)\s*(min|minute|minutes|sec|second|seconds)/i);
  if (timerMatch) {
    const num = Number(timerMatch[1] || timerMatch[2] || 5);
    const isSec = /sec/i.test(cleaned);
    const seconds = Math.max(5, isSec ? num : num * 60);
    const label = isSec ? `${num}s Timer` : `${num}m Timer`;
    return {
      reply: language === 'English' ? `Got it, timer set for ${num} ${isSec ? 'seconds' : 'minutes'}.` : `Sure, ${num} ${isSec ? 'second' : 'minute'} ka timer laga diya.`,
      speakText: language === 'English' ? `Got it, timer set for ${num} ${isSec ? 'seconds' : 'minutes'}.` : `Sure, ${num} ${isSec ? 'second' : 'minute'} ka timer laga diya.`,
      actions: [
        {
          name: 'set_timer',
          args: { seconds, label },
          summary: `${label} started`,
        },
      ],
    };
  }

  return null;
}
