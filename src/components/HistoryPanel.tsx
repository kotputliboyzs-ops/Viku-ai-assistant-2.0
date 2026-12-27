import React from 'react';
import { ExternalLink, RotateCcw, Trash2 } from 'lucide-react';
import { ConversationEntry } from '../types/viku';

interface HistoryPanelProps {
  entries: ConversationEntry[];
  onReplayCommand: (command: string) => void;
  onClear: () => void;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  entries,
  onReplayCommand,
  onClear,
}) => {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-[var(--viku-fg)]">Command History</h2>
          <p className="text-xs text-[var(--viku-muted)] mt-0.5">
            {entries.length} messages · saved on this device
          </p>
        </div>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1.5 text-xs text-[var(--viku-muted)] hover:text-rose-500 transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="py-14 text-center border-t border-[var(--viku-border)]">
          <p className="text-sm text-[var(--viku-fg)]">No commands yet</p>
          <p className="mt-1 text-xs text-[var(--viku-muted)]">
            Say &ldquo;Hey Viku YouTube open kr&rdquo; or tap a quick command to start.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--viku-border)] border-t border-[var(--viku-border)]">
          {[...entries].reverse().map((item) => {
            const time = new Date(item.timestamp).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <div key={item.id} className="py-4 space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-xs text-[var(--viku-muted)]">
                    <span className={item.role === 'assistant' ? 'text-violet-600 dark:text-violet-300 font-medium' : 'text-[var(--viku-fg)] font-medium'}>
                      {item.role === 'assistant' ? 'Viku' : 'You'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{time}</span>
                    {item.source && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.source}</span>
                      </>
                    )}
                  </div>

                  {item.role === 'user' && (
                    <button
                      type="button"
                      onClick={() => onReplayCommand(item.text)}
                      className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-300 hover:underline cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Run again</span>
                    </button>
                  )}
                </div>

                <p
                  className={`text-sm leading-relaxed ${
                    item.error ? 'text-rose-600 dark:text-rose-300' : 'text-[var(--viku-fg)]'
                  }`}
                >
                  {item.text}
                </p>

                {item.actions && item.actions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1">
                    {item.actions.map((act, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-xs text-[var(--viku-muted)]">
                        <span>{act.summary}</span>
                        {act.launchUrl && (
                          <a
                            href={act.launchUrl}
                            target={act.launchUrl.startsWith('tel:') || act.launchUrl.startsWith('sms:') ? undefined : '_blank'}
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-300 hover:underline"
                          >
                            <span>{act.launchLabel || 'Open'}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
