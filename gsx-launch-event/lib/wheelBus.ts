type Listener = (rotation: number) => void;

let rotation = 0;
const listeners = new Set<Listener>();

// The wheel publishes its angle here so decorations (the magnetic gears) follow it without React re-renders.
export const wheelBus = {
  get rotation() {
    return rotation;
  },
  emit(value: number) {
    rotation = value;
    listeners.forEach((listener) => listener(value));
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
