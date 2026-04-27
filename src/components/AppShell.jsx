import React from 'react';
import { Link } from 'react-router-dom';
import WorkspaceSwitcher from './WorkspaceSwitcher';

/**
 * AppShell — the new shared chrome for authenticated pages built as part of the
 * multi-brand cockpit work. Provides a top bar with logo + workspace switcher.
 *
 * Existing pages keep their own bespoke headers. Any page that wants the
 * workspace switcher in scope wraps its content in <AppShell>.
 */
export default function AppShell({ children, title }) {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200">
        <div className="px-6 py-3 flex items-center gap-6">
          <Link to="/studio" className="font-bold text-lg text-[#2C666E]">
            STITCH
          </Link>
          <div className="h-6 w-px bg-gray-200" />
          <WorkspaceSwitcher />
          {title && (
            <>
              <div className="h-6 w-px bg-gray-200" />
              <h1 className="text-sm font-medium text-gray-700">{title}</h1>
            </>
          )}
        </div>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
