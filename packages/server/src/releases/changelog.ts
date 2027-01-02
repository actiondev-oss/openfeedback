export interface ChangelogItem {
  scope?: string;
  text: string;
  prNumber?: string;
  prUrl?: string;
}

export interface ChangelogSection {
  title: string;
  items: ChangelogItem[];
}

export interface ReleaseEntry {
  version: string;
  date?: string;
  releaseUrl?: string;
  sections: ChangelogSection[];
}

export interface ReleaseInfoConfig {
  version: string;
  buildId: string;
  changelogMarkdown?: string;
}

/**
 * Parses standard Google Release Please / Keep a Changelog markdown into
 * structured release entries for the `/v1/changelog` API and embedded UI.
 */
export function parseChangelogMarkdown(markdown: string): ReleaseEntry[] {
  const releases: ReleaseEntry[] = [];
  let currentRelease: ReleaseEntry | null = null;
  let currentSection: ChangelogSection | null = null;

  const lines = markdown.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Match: ## [0.2.0](https://...) (2027-01-03) OR ## 0.2.0 (2027-01-03)
    const releaseMatch = line.match(
      /^##\s+(?:\[v?([^\]]+)\]\(([^)]+)\)|v?([0-9]+\.[0-9]+\.[0-9]+[^\s]*))(?:\s+\(([^)]+)\))?/
    );
    if (releaseMatch) {
      const version = (releaseMatch[1] ?? releaseMatch[3] ?? "").trim();
      const releaseUrl = releaseMatch[2]?.trim();
      const date = releaseMatch[4]?.trim();
      currentRelease = { version, date, releaseUrl, sections: [] };
      releases.push(currentRelease);
      currentSection = null;
      continue;
    }

    // Match: ### Features / ### Bug Fixes / ### Security & Privacy ...
    const sectionMatch = line.match(/^###\s+(.+)$/);
    if (sectionMatch && currentRelease) {
      currentSection = { title: sectionMatch[1].trim(), items: [] };
      currentRelease.sections.push(currentSection);
      continue;
    }

    // Match bullet items: * **scope:** description (#123) or - description
    const itemMatch = line.match(/^[*-]\s+(.+)$/);
    if (itemMatch && currentRelease) {
      if (!currentSection) {
        currentSection = { title: "Changes", items: [] };
        currentRelease.sections.push(currentSection);
      }

      let rawText = itemMatch[1].trim();
      let scope: string | undefined;
      const scopeMatch = rawText.match(/^\*\*([^:*]+):\*\*\s*(.+)$/);
      if (scopeMatch) {
        scope = scopeMatch[1].trim();
        rawText = scopeMatch[2].trim();
      }

      let prNumber: string | undefined;
      let prUrl: string | undefined;
      const mdLinkPr = rawText.match(/\(\[#(\d+)\]\((https?:\/\/[^)]+)\)\)/);
      if (mdLinkPr) {
        prNumber = `#${mdLinkPr[1]}`;
        prUrl = mdLinkPr[2];
        rawText = rawText.replace(mdLinkPr[0], "").trim();
      } else {
        const plainPr = rawText.match(/\(`?#(\d+)`?\)/);
        if (plainPr) {
          prNumber = `#${plainPr[1]}`;
          rawText = rawText.replace(plainPr[0], "").trim();
        }
      }

      currentSection.items.push({ scope, text: rawText, prNumber, prUrl });
    }
  }

  return releases;
}
