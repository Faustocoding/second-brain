"use client";

import { IconInfo } from "./icons";
import { Sheet } from "./motion";

/** Botón ⓘ chiquito. */
export function InfoButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="pressable -m-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted"
    >
      <IconInfo size={16} strokeWidth={2} />
    </button>
  );
}

const Item = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <div>
    <h3 className="text-[15px] font-semibold">{t}</h3>
    <p className="mt-0.5 text-[15px] leading-snug text-muted">{children}</p>
  </div>
);

/** Qué es la fuerza de un hábito (la misma idea que Loop Habit Tracker). */
export default function StrengthInfo({ onClosed }: { onClosed: () => void }) {
  return (
    <Sheet onClosed={onClosed} label="Qué es la fuerza">
      {(close) => (
        <div className="pb-1">
          <h2 className="title-2">¿Qué es la fuerza?</h2>
          <p className="mt-2 text-[15px] leading-snug">
            Es un número de 0 a 100% que mide <b>qué tan instalado está el hábito</b>, no solo si lo hiciste hoy.
          </p>

          <div className="card mt-4 space-y-4 p-4">
            <Item t="📈 Sube y baja de a poco">
              Cada vez que lo cumplís, sube un poquito. Cada día que no, baja un poquito. Un mal día no te borra lo logrado, y un buen día solo
              no te lleva al 100%.
            </Item>
            <Item t="🗓️ Cuánto tarda">
              Haciéndolo todos los días: en 2 semanas llegás a ~50%, en un mes a ~80% y en dos meses a ~95%. Si lo dejás, en unas 2 semanas baja a
              la mitad.
            </Item>
            <Item t="🎯 Según tu frecuencia">
              Se mide contra lo que te propusiste: si es &ldquo;3 veces por semana&rdquo;, cumplir 3 por semana es ir perfecto. En los hábitos menos
              frecuentes los cambios son más lentos.
            </Item>
            <Item t="🔢 Cantidad y evitar">
              En los de cantidad cuenta la parte de la meta que hiciste (la mitad de los vasos suma la mitad). En los de evitar arrancás en 100% y
              baja cuando caés.
            </Item>
            <Item t="➖ Días salteados">No suman ni restan: sirven para cuando estás enfermo o de viaje.</Item>
          </div>

          <div className="card mt-3 space-y-4 p-4">
            <Item t="Fuerza promedio">El promedio de la fuerza de todos tus hábitos activos.</Item>
            <Item t="🔥 Días perfectos">Días seguidos en los que cumpliste todos. El de hoy suma recién cuando lo completás.</Item>
            <Item t="🔥 Racha (en cada hábito)">Días seguidos cumpliéndolo. Mide la constancia reciente; la fuerza, el hábito a largo plazo.</Item>
          </div>

          <button onClick={() => close()} className="btn btn-primary mt-5 w-full">
            Entendido
          </button>
        </div>
      )}
    </Sheet>
  );
}
