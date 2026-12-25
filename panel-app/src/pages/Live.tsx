import { Beads, MessageBody, Meta, wordsOf } from '../components/Message';
import { Empty, Head } from '../components/ui';
import { fa } from '../lib/format';
import type { State } from '../types';

export function Live({ state }: { state: State }) {
  const recent = state.recent.slice(-60).reverse();
  return (
    <section>
      <Head title="جریان زنده" />
      <p className="hint">
        همه‌ی پیام‌های تازه‌ی گروه‌ها. آن‌هایی که با یک قانون جور باشند مُهره می‌گیرند؛ بقیه ذخیره نمی‌شوند و با بستن برنامه پاک می‌شوند.
        {recent.length > 0 && ` ${fa(state.seen)} پیام از زمان اجرا دیده شده.`}
      </p>
      {recent.length === 0 && <Empty title="هنوز پیامی نرسیده"><p>به محض این‌که در یکی از گروه‌ها کسی بنویسد، اینجا دیده می‌شود.</p></Empty>}
      <ol className="messages">
        {recent.map((m) => {
          const tags = state.rules.filter((r) => Match.matches(r, m));
          return (
            <li key={`${m.chat_id}/${m.id}`} className={`message arrive${tags.length ? '' : ' missed'}`}>
              <Beads tags={tags} />
              <div>
                <Meta message={m} />
                <MessageBody message={m} words={wordsOf(tags, state.rules)} />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
