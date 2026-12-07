import { createContext, useContext, useEffect } from 'react';

export type EntityBreadcrumbState = 'loading' | 'ready' | 'unavailable';

type SetEntityBreadcrumb = (label: string | null, state: EntityBreadcrumbState) => void;

const EntityBreadcrumbContext = createContext<SetEntityBreadcrumb>(() => undefined);

export function EntityBreadcrumbProvider({ setBreadcrumb, children }: {
  setBreadcrumb: SetEntityBreadcrumb;
  children: React.ReactNode;
}) {
  return <EntityBreadcrumbContext.Provider value={setBreadcrumb}>{children}</EntityBreadcrumbContext.Provider>;
}

export function useEntityBreadcrumb(label: string | null, state: EntityBreadcrumbState): void {
  const setBreadcrumb = useContext(EntityBreadcrumbContext);
  useEffect(() => {
    setBreadcrumb(label, state);
    return () => setBreadcrumb(null, 'loading');
  }, [label, setBreadcrumb, state]);
}
