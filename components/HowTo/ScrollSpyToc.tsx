'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

interface Section {
  id: string;
  label: string;
}

interface ScrollSpyTocProps {
  sections: Section[];
}

/**
 * Renders a sticky table of contents that highlights the section in view.
 *
 * @param props.sections - Ordered list of headings to include in the TOC.
 */
export default function ScrollSpyToc({ sections }: Readonly<ScrollSpyTocProps>) {
  const [activeId, setActiveId] = useState<string>('');

  useEffect(() => {
    const headings = sections
      .map(({ id }) => document.getElementById(id))
      .filter((heading): heading is HTMLElement => heading !== null);
    let frame = 0;

    // The section being read is the last one whose heading has passed the top quarter of the
    // screen. Comparing heading positions works for long sections, which never fill enough of
    // an observer's band to count as visible.
    const update = () => {
      frame = 0;
      const line = window.innerHeight / 4;
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let current = headings[0]?.id ?? '';
      for (const heading of headings) {
        if (atBottom || heading.getBoundingClientRect().top <= line) current = heading.id;
        else break;
      }
      setActiveId(current);
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(update);
    };

    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [sections]);

  const handleLinkClick = (id: string) => {
    // Dispatch analytics event
    if (globalThis.window !== undefined) {
      globalThis.dispatchEvent(
        new CustomEvent('analytics', {
          detail: { event: 'toc_click', id },
        })
      );
    }
  };

  return (
    <div className="hidden md:block md:sticky md:top-24 bg-white rounded-xl shadow-lg p-6">
      <h3 className="text-lg font-semibold text-gray-900 mb-4">📋 Table of Contents</h3>
      <nav aria-label="Table of contents">
        <ul className="space-y-2">
          {sections.map((section, index) => (
            <li key={section.id}>
              <Link
                href={`#${section.id}`}
                prefetch={false}
                onClick={() => handleLinkClick(section.id)}
                className={`block py-1 px-2 rounded-md transition-colors text-sm ${
                  activeId === section.id
                    ? 'text-purple-700 font-semibold bg-purple-50'
                    : 'text-blue-600 hover:text-blue-800 hover:bg-blue-50'
                }`}
              >
                {index + 1}. {section.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
