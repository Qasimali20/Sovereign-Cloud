import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { useProjects } from "./api/hooks";
import type { Project } from "./api/types";

const PROJECT_KEY = "tap.project";

interface ProjectState {
  project: Project | undefined;
  projects: Project[];
  select: (id: string) => void;
}

const ProjectContext = createContext<ProjectState | null>(null);

function stored(): string | null {
  try {
    return localStorage.getItem(PROJECT_KEY);
  } catch {
    return null;
  }
}

export function ProjectProvider({ children }: { children: ReactNode }) {
  const { data: projects = [] } = useProjects();
  const [selected, setSelected] = useState<string | null>(stored);

  const value = useMemo<ProjectState>(() => {
    const project = projects.find((p) => p.id === selected) ?? projects[0];
    return {
      project,
      projects,
      select: (id: string) => {
        setSelected(id);
        try {
          localStorage.setItem(PROJECT_KEY, id);
        } catch {
          // remembered for this tab only
        }
      },
    };
  }, [projects, selected]);

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject(): ProjectState {
  const state = useContext(ProjectContext);
  if (!state) throw new Error("useProject outside ProjectProvider");
  return state;
}

/** The current project id; pages only render once it is known. */
export function useProjectId(): string {
  const { project } = useProject();
  return project?.id ?? "";
}
