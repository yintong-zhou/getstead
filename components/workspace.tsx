"use client";

import { motion, type Transition } from "motion/react";
import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { readSidebarCompact, saveSidebarCompact, subscribeSidebar } from "./profile/appearance";
import { Icon, type IconName } from "./icon";

export type NavEntry = { id: string; href: string; icon: IconName; label: string; short: string; current?: "page" | "true" };

const MotionLink = motion.create(Link);
// A spring, not a tween: people flip this often, and a spring keeps its velocity when interrupted.
const spring: Transition = { type: "spring", bounce: 0, duration: 0.35 };

/**
 * The page frame. From 1280px the sidebar can shrink to icons only for a fuller working area.
 * Motion `layout` resizes the panel and slides the items and the page with transforms; the labels only fade.
 * Before hydration the choice comes from <html data-sidebar> (set by sidebarBootstrap), so nothing flashes.
 */
export function Workspace({ wordmark, items, navLabel, navClassName, profile, labels, before, after, children }: {
  wordmark: ReactNode; items: NavEntry[]; navLabel: string; navClassName: string; profile: ReactNode;
  labels: { collapse: string; expand: string }; before: ReactNode; after: ReactNode; children: ReactNode;
}) {
  // null on the server: the attribute set before paint decides until the browser's choice is known.
  const compact = useSyncExternalStore(subscribeSidebar, readSidebarCompact, () => null);
  const toggleLabel = compact ? labels.expand : labels.collapse;

  return (
    <div className="workspace" data-sidebar={compact === null ? undefined : compact ? "compact" : "full"}>
      {before}
      <motion.aside className="sidebar" layout transition={spring} style={{ borderRadius: 24 }}>
        <motion.div className="wordmark" layout="position" transition={spring}>{wordmark}</motion.div>
        <nav id="desktop-navigation" className={navClassName} aria-label={navLabel}>
          {items.map(({ id, href, icon, label, short, current }) => (
            <MotionLink key={id} className="nav-item" href={href} title={label} aria-label={label} aria-current={current}
              layout="position" transition={spring}>
              <Icon name={icon} />
              <span className="nav-label-short" aria-hidden="true">{short}</span>
              <motion.span className="nav-label-full" aria-hidden="true" initial={false}
                animate={{ opacity: compact ? 0 : 1 }} transition={{ duration: 0.2, delay: compact ? 0 : 0.08 }}>{label}</motion.span>
            </MotionLink>
          ))}
        </nav>
        <motion.button type="button" className="nav-item sidebar-toggle" layout="position" transition={spring}
          aria-controls="desktop-navigation" aria-expanded={!compact} aria-label={toggleLabel} title={toggleLabel}
          onClick={() => saveSidebarCompact(!compact)}>
          <motion.span className="sidebar-toggle-icon" initial={false} animate={{ rotate: compact ? 180 : 0 }} transition={spring}>
            <Icon name="chevronLeft" />
          </motion.span>
          <motion.span className="nav-label-full" aria-hidden="true" initial={false}
            animate={{ opacity: compact ? 0 : 1 }} transition={{ duration: 0.2, delay: compact ? 0 : 0.08 }}>{labels.collapse}</motion.span>
        </motion.button>
        <motion.div className="sidebar-profile" layout="position" transition={spring}>{profile}</motion.div>
      </motion.aside>

      {/* Only the position moves: the page slides with the sidebar instead of jumping, and its text is never scaled. */}
      <motion.main id="main" className="main-content" tabIndex={-1} layout="position" transition={spring}>
        {children}
      </motion.main>
      {after}
    </div>
  );
}
