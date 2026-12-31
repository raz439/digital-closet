import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { fetchAdminUsers, type AdminUser } from '../lib/adminApi';

const ALL_USERS = { id: '', name: 'All users', email: '' };

/** Picks a user from the list, or by typing a part of the name or the email. */
export function UserFilter({
  value,
  onChange,
}: {
  /** The id of the chosen user, or '' for all users. */
  value: string;
  onChange: (id: string) => void;
}) {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  // What was typed since the list opened.
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();

  useEffect(() => {
    fetchAdminUsers().then(setUsers, () => setFailed(true));
  }, []);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const everyone = [ALL_USERS, ...(users ?? [])];
  const chosen = everyone.find((user) => user.id === value);
  const typed = query.trim().toLocaleLowerCase();
  const matches = typed
    ? everyone.filter(
        (user) => user.id && `${user.name} ${user.email}`.toLocaleLowerCase().includes(typed),
      )
    : everyone;

  const show = () => {
    if (open) return;
    setQuery('');
    setActive(Math.max(0, chosen ? everyone.indexOf(chosen) : 0));
    setOpen(true);
  };
  const choose = (user: AdminUser) => {
    setOpen(false);
    if (user.id !== value) onChange(user.id);
  };
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) show();
      else if (matches.length > 0) {
        const move = event.key === 'ArrowDown' ? 1 : -1;
        setActive((active + move + matches.length) % matches.length);
      }
    } else if (event.key === 'Enter') {
      if (!open) show();
      else if (matches[active]) choose(matches[active]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  let message = '';
  if (failed) message = 'Could not load the users. Reload the page to try again.';
  else if (users === null) message = 'Loading...';
  else if (matches.length === 0) message = 'No user with photos matches.';

  return (
    <div className="relative w-full sm:mb-2 sm:w-64">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label="Filter by user"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        value={open ? query : (chosen?.name ?? (users ? 'Unknown user' : ''))}
        placeholder={open ? 'Type a name or email' : ''}
        onFocus={show}
        onClick={show}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        className="min-h-9 w-full truncate rounded-[5px] border border-stone-200 bg-white py-2 pl-3 pr-9 text-sm text-stone-700 outline-none transition-colors placeholder:text-stone-500 hover:border-stone-300 focus:border-stone-400"
      />
      <ChevronDown
        className={`pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`}
        strokeWidth={1.5}
      />
      {open && (
        // Pressing the mouse here must not take the focus, which would close the list.
        <div
          onMouseDown={(event) => event.preventDefault()}
          className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-72 overflow-y-auto rounded-[5px] border border-stone-200 bg-white py-1 text-sm shadow-[0_10px_30px_rgba(28,25,23,0.10)]"
        >
          <ul ref={listRef} id={`${id}-list`} role="listbox" aria-label="Users">
            {matches.map((user, index) => (
              <li
                key={user.id}
                id={`${id}-${index}`}
                role="option"
                aria-selected={user.id === value}
                onMouseEnter={() => setActive(index)}
                onClick={() => {
                  choose(user);
                  // Closes the keyboard on a phone.
                  inputRef.current?.blur();
                }}
                className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 ${
                  index === active ? 'bg-stone-50' : ''
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-stone-700">{user.name}</span>
                  {user.email && user.email !== user.name && (
                    <span className="block truncate text-xs text-stone-500">{user.email}</span>
                  )}
                </span>
                {user.id === value && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-stone-700" strokeWidth={1.5} />
                )}
              </li>
            ))}
          </ul>
          {message && (
            <p role="status" className="px-3 py-2 text-stone-500">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
