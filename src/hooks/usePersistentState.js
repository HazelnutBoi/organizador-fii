import { useState, useEffect, useRef, useCallback } from 'react';
import { ref, onValue, set } from 'firebase/database';
import { db } from '../firebaseConfig';

const sanitizeForFirebase = (value) => {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirebase(item));
  }
  const cleanObj = {};
  Object.entries(value).forEach(([k, v]) => {
    if (v !== undefined) {
      cleanObj[k] = sanitizeForFirebase(v);
    }
  });
  return cleanObj;
};

export function usePersistentState(key, initialValue) {
  const initialRef = useRef(initialValue);
  const [state, setState] = useState(initialValue);
  const [loading, setLoading] = useState(true);
  const stateRef = useRef(initialValue);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    setLoading(true);
    const dataRef = ref(db, key);

    const unsubscribe = onValue(
      dataRef,
      (snapshot) => {
        const data = snapshot.val();
        let nextValue = initialRef.current;

        if (data !== null && data !== undefined) {
          if (Array.isArray(initialRef.current)) {
            nextValue = Array.isArray(data)
              ? data.filter((v) => v !== null && v !== undefined)
              : Object.values(data).filter((v) => v !== null && v !== undefined);
          } else {
            nextValue = data;
          }
        }

        stateRef.current = nextValue;
        setState(nextValue);
        setLoading(false);
      },
      (error) => {
        console.error(`Error leyendo Firebase (${key}):`, error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [key]);

  const setValue = useCallback(
    (newValue) => {
      try {
        const resolved =
          typeof newValue === 'function' ? newValue(stateRef.current) : newValue;
        const sanitized = sanitizeForFirebase(resolved);
        stateRef.current = resolved;
        setState(resolved);
        set(ref(db, key), sanitized).catch((error) => {
          console.error(`Error guardando en Firebase (${key}):`, error);
        });
      } catch (error) {
        console.error(`Error procesando estado (${key}):`, error);
      }
    },
    [key]
  );

  return [state, setValue, loading];
}