import { ExternalLink } from "lucide-react";

import {
  GithubLogo,
  PlatformChip,
  repositoryLabel,
  TechStackChip,
} from "@/components/projects/ProjectBranding";
import type { ProjectDoc } from "@/lib/db/types";
import { projectTypeOf } from "@/lib/projects/progress";

export function hasProjectFacts(project: ProjectDoc): boolean {
  return Boolean(
    project.description ||
      (projectTypeOf(project) === "content"
        ? project.topic || project.contentPlatforms?.length
        : project.repositoryUrl || project.techStack?.length),
  );
}

/** What was filled in about a project. Anything left empty is left out. */
export default function ProjectFacts({ project }: { project: ProjectDoc }) {
  const isContent = projectTypeOf(project) === "content";
  const { description, topic, repositoryUrl } = project;
  const chips = isContent
    ? (project.contentPlatforms ?? []).map((platform) => (
        <PlatformChip key={platform} platform={platform} />
      ))
    : (project.techStack ?? []).map((name) => <TechStackChip key={name} name={name} />);

  return (
    <div className="space-y-2 text-sm">
      {description ? (
        <p className="line-clamp-3 break-words text-neutral-300">{description}</p>
      ) : null}
      {isContent && topic ? (
        <p className="break-words text-neutral-400">
          Topic: <span className="text-neutral-100">{topic}</span>
        </p>
      ) : null}
      {!isContent && repositoryUrl ? (
        <a
          href={repositoryUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg text-neutral-100 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <GithubLogo className="h-4 w-4 shrink-0" />
          <span className="truncate">{repositoryLabel(repositoryUrl)}</span>
          <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
        </a>
      ) : null}
      {chips.length > 0 ? <div className="flex flex-wrap gap-1.5">{chips}</div> : null}
    </div>
  );
}
