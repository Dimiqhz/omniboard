import {
  createContext,
  Profiler,
  useContext,
  type ReactNode,
  type ProfilerOnRenderCallback,
} from 'react';

/** Receiver of re-render measurements; unset in the app and provided by performance tests. */
export const RenderProbeContext = createContext<ProfilerOnRenderCallback | undefined>(undefined);

/** Marks part of the board for measurement; the callback fires only when that part re-renders. */
export function RenderProbe({
  id,
  children,
}: {
  readonly id: string;
  readonly children: ReactNode;
}) {
  const onRender = useContext(RenderProbeContext);
  if (onRender === undefined) return children;
  return (
    <Profiler id={id} onRender={onRender}>
      {children}
    </Profiler>
  );
}
