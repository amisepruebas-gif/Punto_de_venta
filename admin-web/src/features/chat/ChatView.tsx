import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  Clock,
  CornerUpLeft,
  ImagePlus,
  Loader2,
  Send,
  Smile,
  Users,
  X,
} from "lucide-react";
import { compressToWebP } from "@/lib/image";
import { horaDe, nombreDeDia } from "@/lib/dias";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { useCapa } from "@/hooks/useCapa";
import { generarID, type ChatTipo } from "@shared";
import {
  enviarMensajeImagenAdmin,
  enviarMensajeTextoAdmin,
  marcarAperturaAdmin,
  marcarUltimoMensajeLeidoAdmin,
} from "./chatAdminService";
import { useChatActivo, type MensajeRender } from "./useChatActivo";
import { ImageLightbox } from "./ImageLightbox";
import { GrupoMiembrosPanel } from "./GrupoMiembrosPanel";

const CHAT_IMG_MAX_BYTES = 700 * 1024;

/** Lo que hay que subir desde el último mensaje para que salga «Ir al final». */
const LEJOS_PX = 200;

const EMOJIS = [
  "😀", "😁", "😂", "🤣", "😊", "😍", "😘", "😎",
  "🤩", "🤔", "🙃", "😅", "😇", "🥳", "😉", "😏",
  "😢", "😭", "😡", "🤬", "🤯", "🥺", "😱", "😴",
  "👍", "👎", "👌", "👏", "🙏", "💪", "🤝", "✌️",
  "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "💔",
  "🔥", "✨", "⭐", "💯", "🎉", "🎁", "🎈", "💰",
  "✅", "❌", "⚠️", "❓", "❗", "💬", "📌", "📷",
];

/** Botón de puro ícono: 44 px para el dedo, 40 px en computadora. */
const BOTON_ICONO =
  "flex h-11 w-11 shrink-0 touch-manipulation select-none items-center justify-center rounded-full transition-colors [-webkit-tap-highlight-color:transparent] active:bg-accent disabled:opacity-40 lg:h-10 lg:w-10 lg:rounded-md [@media(hover:hover)]:hover:bg-accent";

/** Con el dedo: escribir abre un teclado que tapa media pantalla. */
const conDedo = () => window.matchMedia("(pointer: coarse)").matches;

type ReplyTo = {
  huella: string;
  remitenteNombre: string;
  texto?: string;
  imagenUrl?: string;
};

type Props = {
  chatId: string;
  tipo: ChatTipo;
  /** Etiqueta principal a mostrar en el header (nombre del nodo, otro
   *  admin, etc.). El componente no lo calcula porque depende de joins
   *  con otros catálogos (nodos, colaboradores, whitelist). */
  titulo: string;
  /** Subtítulo opcional (ej. "Grupo del nodo · 3 miembros"). */
  subtitulo?: string;
  /** Regresa a la lista. Solo se ve donde la lista y el chat no caben juntos. */
  onVolver: () => void;
};

/**
 * Vista de un chat (grupo o directo) desde el lado admin: un solo chat por
 * montaje (el padre le pone `key`).
 *
 *   - Burbujas con respuestas y visor de fotos
 *   - Escribir: texto + emojis + foto (compresión WebP ≤ 700 KB)
 *   - Se abre en el último mensaje; los anteriores se cargan al subir
 *   - Marca la apertura al abrir y lo leído al llegar un mensaje
 *   - Agrega al admin a `miembros` si no está (superadmin abriendo un grupo
 *     donde no entró por whitelist)
 */
export function ChatView({ chatId, tipo, titulo, subtitulo, onVolver }: Props) {
  const auth = useAuth();
  const uid = auth.user?.user.uid ?? null;
  const role = auth.user?.claims.role ?? null;
  const nombreAdmin =
    auth.user?.user.displayName ??
    auth.user?.user.email ??
    "Admin";

  const {
    negocioId,
    meta,
    mensajes,
    error: errorCarga,
    cargando,
    hayAnteriores,
    cargarAnteriores,
  } = useChatActivo({ chatId, tipo });

  const [texto, setTexto] = useState("");
  /** Mis mensajes que todavía no confirma el servidor (llevan un reloj). */
  const [enviando, setEnviando] = useState<ReadonlySet<string>>(new Set());
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<ReplyTo | null>(null);
  const [foto, setFoto] = useState<string | null>(null);
  const { abierta: fotoAbierta, abrir: abrirFoto, cerrar: cerrarFoto } = useCapa("foto");
  const capaMiembros = useCapa("miembros");
  const [lejos, setLejos] = useState(false);
  const [hayNuevos, setHayNuevos] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** Lo marcado en el campo: dónde va el emoji. Se guarda aparte porque sin el
   *  foco (en el teléfono, con los emojis abiertos) el campo pierde el lugar. */
  const marcadoRef = useRef<[inicio: number, fin: number]>([0, 0]);
  const listaRef = useRef<HTMLDivElement>(null);
  const anterioresRef = useRef<HTMLDivElement>(null);

  // Refs para evitar writes redundantes a `meta.estadoPorMiembro` (fix #1
  // y #2 del audit Fase F):
  //   - aperturaHechaRef: ya se mandó el write de apertura (`ultimaApertura`
  //     + posible autoAdd). Evita loop infinito porque `meta` está en deps y
  //     nuestro propio write hace que el snapshot vuelva con un meta nuevo.
  //   - ultimaHuellaMarcadaRef: huella del último mensaje cuyo
  //     `ultimoMensajeLeido` ya escribimos. Evita reescribir el mismo
  //     valor mil veces ante re-snapshots.
  const aperturaHechaRef = useRef(false);
  const ultimaHuellaMarcadaRef = useRef<string | null>(null);

  const ultimo = mensajes.at(-1);
  const ultimaHuella = ultimo?.huella ?? null;

  // La lista está al revés (`flex-col-reverse`): su 0 es el último mensaje. Por
  // eso abre abajo y se queda abajo cuando carga una foto, se abre el teclado o
  // llegan los días anteriores, sin acomodarla a mano.
  function irAlFinal() {
    listaRef.current?.scrollTo({ top: 0 });
  }

  // Mensaje nuevo: baja, salvo que esté leyendo más arriba (y no sea suyo).
  useEffect(() => {
    if (!ultimo) return;
    if (!lejos || ultimo.remitenteId === uid) irAlFinal();
    else setHayNuevos(true);
    // Solo cuando cambia el último mensaje.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ultimaHuella]);

  // Los anteriores se piden al acercarse a la punta (o si no llenan la pantalla).
  useEffect(() => {
    const punta = anterioresRef.current;
    if (!punta || !hayAnteriores) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) cargarAnteriores();
      },
      { root: listaRef.current, rootMargin: "300px 0px 0px" },
    );
    io.observe(punta);
    return () => io.disconnect();
  }, [hayAnteriores, cargarAnteriores]);

  // El campo crece con el mensaje, hasta su `max-h`.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`; // + bordes
  }, [texto]);

  // Marcar apertura / ultimoMensajeLeido. Lógica dual:
  //   - Primera vez en este chat: write completo (timestamp + huella +
  //     autoAdd si aplica).
  //   - Mensaje nuevo mientras estaba abierto: write solo de
  //     `ultimoMensajeLeido`, NO toca `ultimaApertura` (evita write
  //     amplification por cada mensaje recibido).
  useEffect(() => {
    if (!negocioId || !uid || !meta) return;

    if (!aperturaHechaRef.current) {
      aperturaHechaRef.current = true;
      ultimaHuellaMarcadaRef.current = ultimaHuella;
      // Auto-add a `meta.miembros` con arrayUnion para admins que aún no
      // están en el grupo. Aplica tanto a admin-real (no está en
      // whitelist por diseño) como a admin-delegado (que pudo haberse
      // agregado DESPUÉS del registro del nodo y por eso no quedó en el
      // miembros inicial del grupo). Spec doc 14: ambos roles
      // "entran automáticamente a todos los grupos".
      const autoAddMember =
        (role === "superadmin" || role === "admin") &&
        tipo === "grupo" &&
        !meta.miembros?.includes(uid);
      marcarAperturaAdmin({
        negocioId,
        chatId,
        tipo,
        uid,
        ...(ultimaHuella ? { huellaUltimoMensaje: ultimaHuella } : {}),
        autoAddMember,
      }).catch((e) => {
        console.warn("marcarAperturaAdmin:", e);
      });
      return;
    }

    // No es apertura inicial. Solo actualizar huella si cambió.
    if (ultimaHuella && ultimaHuella !== ultimaHuellaMarcadaRef.current) {
      ultimaHuellaMarcadaRef.current = ultimaHuella;
      marcarUltimoMensajeLeidoAdmin({
        negocioId,
        chatId,
        tipo,
        uid,
        huella: ultimaHuella,
      }).catch((e) => {
        console.warn("marcarUltimoMensajeLeidoAdmin:", e);
      });
    }
  }, [negocioId, uid, chatId, tipo, meta, ultimaHuella, role]);

  function alternarEmojis() {
    // Con el dedo, el panel ocupa el lugar del teclado.
    if (!emojiOpen && conDedo()) inputRef.current?.blur();
    setEmojiOpen(!emojiOpen);
  }

  function insertarEmoji(emoji: string) {
    const [inicio, fin] = marcadoRef.current;
    const antes = texto.slice(0, inicio) + emoji;
    setTexto(antes + texto.slice(fin));
    marcadoRef.current = [antes.length, antes.length];
    // Con el dedo no se enfoca: abriría el teclado encima de los emojis.
    if (conDedo()) return;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(antes.length, antes.length);
    });
  }

  /** Vacía lo escrito para mandarlo. Devuelve cómo regresarlo si no se pudo. */
  function tomarBorrador() {
    const borrador = { texto: texto.trim(), cita: replyTo };
    setTexto("");
    setReplyTo(null);
    setEmojiOpen(false);
    setError(null);
    return {
      ...borrador,
      // Sin pisar lo que ya esté escribiendo.
      regresar: () => {
        setTexto((t) => t || borrador.texto);
        setReplyTo((r) => r ?? borrador.cita);
      },
    };
  }

  async function onElegirImagen(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !negocioId || !uid || subiendoFoto) return;
    if (!file.type.startsWith("image/")) {
      setError("El archivo no es una imagen.");
      return;
    }
    if (!navigator.onLine) {
      setError("Sin internet no se pueden mandar fotos.");
      return;
    }
    const { texto: pie, cita, regresar } = tomarBorrador();
    let fallo = "No se pudo procesar la imagen.";
    setSubiendoFoto(true);
    try {
      const blob = await compressToWebP(file, { maxBytes: CHAT_IMG_MAX_BYTES });
      const baseName = file.name.replace(/\.[^.]+$/, "") || "imagen";
      fallo = "No se pudo enviar la imagen.";
      await enviarMensajeImagenAdmin({
        negocioId,
        chatId,
        tipo,
        uid,
        remitenteNombre: nombreAdmin,
        texto: pie,
        archivo: new File([blob], `${baseName}.webp`, { type: "image/webp" }),
        ...(cita ? { reply: cita } : {}),
      });
    } catch (err) {
      console.error("onElegirImagen:", err);
      setError(fallo);
      regresar();
    } finally {
      setSubiendoFoto(false);
      // Para seguir escribiendo; con el dedo no: el teclado taparía la foto.
      if (!conDedo()) inputRef.current?.focus();
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim() || !negocioId || !uid) return;
    // El campo queda libre de inmediato (así el teclado no se cierra) y el
    // mensaje sale en la lista con un reloj hasta que el servidor lo confirma.
    const { texto: limpio, cita, regresar } = tomarBorrador();
    const huella = generarID();
    setEnviando((s) => new Set(s).add(huella));
    try {
      await enviarMensajeTextoAdmin({
        negocioId,
        chatId,
        tipo,
        uid,
        remitenteNombre: nombreAdmin,
        texto: limpio,
        huella,
        ...(cita ? { reply: cita } : {}),
      });
    } catch (err) {
      console.error("enviarMensajeTextoAdmin:", err);
      setError("No se pudo enviar el mensaje.");
      regresar();
    } finally {
      setEnviando((s) => {
        const quedan = new Set(s);
        quedan.delete(huella);
        return quedan;
      });
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    e.currentTarget.form?.requestSubmit();
  }

  // Estables: si no, la lista entera se vuelve a pintar con cada letra.
  const responderA = useCallback((m: MensajeRender) => {
    setReplyTo({
      huella: m.huella,
      remitenteNombre: m.remitenteNombre,
      texto: m.texto || (m.mediaUrl ? "📷 Imagen" : ""),
      imagenUrl: m.mediaUrl,
    });
    inputRef.current?.focus();
  }, []);
  const ampliar = useCallback(
    (url: string) => {
      setFoto(url);
      abrirFoto();
    },
    [abrirFoto],
  );

  return (
    <>
      <div className="flex h-full min-h-0 flex-col bg-card" data-chat={chatId}>
        <header className="flex shrink-0 items-center gap-1 border-b px-1 pb-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] lg:justify-between lg:gap-2 lg:p-3">
          <button
            type="button"
            onClick={onVolver}
            aria-label="Volver a los chats"
            className={cn(BOTON_ICONO, "lg:hidden")}
          >
            <ArrowLeft className="h-6 w-6" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold leading-tight lg:leading-normal">
              {titulo}
            </h2>
            {subtitulo && (
              <p className="truncate text-xs text-muted-foreground">
                {subtitulo}
              </p>
            )}
          </div>
          {tipo === "grupo" && (
            <button
              type="button"
              onClick={capaMiembros.abrir}
              aria-label="Ver miembros y habilitar colaboradores"
              className={cn(BOTON_ICONO, "text-sm font-medium lg:h-9 lg:w-auto lg:px-3")}
            >
              <Users className="h-5 w-5 lg:mr-1 lg:h-4 lg:w-4" />
              <span className="hidden lg:inline">Miembros</span>
            </button>
          )}
        </header>

        <div className="relative min-h-0 flex-1">
          <div
            ref={listaRef}
            onScroll={(e) => {
              const subio = -e.currentTarget.scrollTop > LEJOS_PX;
              setLejos(subio);
              if (!subio) setHayNuevos(false);
            }}
            className="flex h-full flex-col-reverse overflow-y-auto overscroll-contain px-3"
            data-mensajes
          >
            <div className="py-3 lg:mb-auto">
              {/* `overflow-anchor`: si el navegador conserva el lugar de este renglón
                  y no el de los mensajes, al llegar los anteriores brinca a la punta. */}
              <div
                ref={anterioresRef}
                className="flex min-h-px justify-center text-xs text-muted-foreground [overflow-anchor:none]"
              >
                {cargando && <span className="py-2">Cargando…</span>}
              </div>
              {errorCarga ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No se pudieron cargar los mensajes. Revisa tu internet.
                </p>
              ) : (
                !cargando &&
                mensajes.length === 0 && (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Sin mensajes todavía.
                  </p>
                )
              )}
              <MensajesLista
                mensajes={mensajes}
                miMemberId={uid ?? ""}
                enviando={enviando}
                onResponder={responderA}
                onAbrirImagen={ampliar}
              />
            </div>
          </div>
          {lejos && (
            <button
              type="button"
              onClick={irAlFinal}
              aria-label={hayNuevos ? "Mensaje nuevo: ir al final" : "Ir al final"}
              className="absolute bottom-3 right-3 z-10 flex h-11 w-11 touch-manipulation items-center justify-center rounded-full border bg-card shadow-md [-webkit-tap-highlight-color:transparent] active:bg-accent"
            >
              <ArrowDown className="h-5 w-5" />
              {hayNuevos && (
                <span className="absolute right-0 top-0 h-3 w-3 rounded-full border-2 border-card bg-emerald-600" />
              )}
            </button>
          )}
        </div>

        {replyTo && (
          <div className="flex shrink-0 items-center gap-2 border-t bg-muted/40 py-1 pl-3 pr-1 lg:items-start lg:py-2 lg:pr-3">
            <CornerUpLeft className="h-4 w-4 shrink-0 text-muted-foreground lg:mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">
                Respondiendo a {replyTo.remitenteNombre}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {replyTo.texto || "📷 Imagen"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancelar respuesta"
              className={BOTON_ICONO}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {emojiOpen && (
          <div className="grid max-h-56 shrink-0 grid-cols-8 gap-1 overflow-y-auto overscroll-contain border-t bg-muted/30 p-2 lg:max-h-40">
            {EMOJIS.map((e) => (
              <button
                type="button"
                key={e}
                onClick={() => insertarEmoji(e)}
                className="touch-manipulation select-none rounded py-1.5 text-2xl [-webkit-tap-highlight-color:transparent] active:bg-muted lg:p-1 [@media(hover:hover)]:hover:bg-muted"
              >
                {e}
              </button>
            ))}
          </div>
        )}

        {subiendoFoto && (
          <p
            role="status"
            className="flex shrink-0 items-center gap-2 border-t px-3 py-2 text-sm text-muted-foreground"
          >
            <Loader2 className="h-4 w-4 animate-spin" />
            Enviando foto…
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="shrink-0 border-t border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive lg:text-xs"
          >
            {error}
          </p>
        )}

        <form
          onSubmit={onSubmit}
          className="flex shrink-0 items-end gap-1 border-t px-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 lg:gap-2 lg:px-2"
        >
          <button
            type="button"
            onClick={alternarEmojis}
            aria-label="Emojis"
            aria-expanded={emojiOpen}
            className={BOTON_ICONO}
          >
            <Smile className="h-6 w-6 lg:h-5 lg:w-5" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Imagen"
            disabled={subiendoFoto}
            className={BOTON_ICONO}
          >
            <ImagePlus className="h-6 w-6 lg:h-5 lg:w-5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={onElegirImagen}
          />
          <textarea
            ref={inputRef}
            rows={1}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={onKeyDown}
            onSelect={(e) => {
              const { selectionStart, selectionEnd } = e.currentTarget;
              marcadoRef.current = [selectionStart, selectionEnd];
            }}
            onFocus={() => {
              if (conDedo()) setEmojiOpen(false);
            }}
            placeholder="Escribe un mensaje…"
            aria-label="Mensaje"
            enterKeyHint="send"
            autoComplete="off"
            className="max-h-[8.5rem] min-h-11 min-w-0 flex-1 resize-none rounded-3xl border bg-background px-4 py-2.5 text-base leading-snug focus:outline-none focus:ring-2 focus:ring-primary/40 lg:min-h-10 lg:rounded-md lg:px-3 lg:py-2 lg:text-sm"
          />
          <button
            type="submit"
            // Sin esto, tocar «Enviar» le quita el foco al campo y cierra el teclado.
            onMouseDown={(e) => e.preventDefault()}
            disabled={!texto.trim()}
            aria-label="Enviar"
            className="flex h-11 w-11 shrink-0 touch-manipulation select-none items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity [-webkit-tap-highlight-color:transparent] active:opacity-80 disabled:opacity-40 lg:h-10 lg:w-10 lg:rounded-md"
          >
            <Send className="h-5 w-5 lg:h-4 lg:w-4" />
          </button>
        </form>
      </div>

      <ImageLightbox src={fotoAbierta ? foto : null} onClose={cerrarFoto} />

      {tipo === "grupo" && (
        <GrupoMiembrosPanel
          nodoId={chatId}
          meta={meta}
          open={capaMiembros.abierta}
          onClose={capaMiembros.cerrar}
        />
      )}
    </>
  );
}

const MensajesLista = memo(function MensajesLista({
  mensajes,
  miMemberId,
  enviando,
  onResponder,
  onAbrirImagen,
}: {
  mensajes: MensajeRender[];
  miMemberId: string;
  enviando: ReadonlySet<string>;
  onResponder: (m: MensajeRender) => void;
  onAbrirImagen: (url: string) => void;
}) {
  const grupos: Array<{ ymd: string; mensajes: MensajeRender[] }> = [];
  for (const m of mensajes) {
    const last = grupos[grupos.length - 1];
    if (last && last.ymd === m.ymd) {
      last.mensajes.push(m);
    } else {
      grupos.push({ ymd: m.ymd, mensajes: [m] });
    }
  }

  return (
    <div className="space-y-3">
      {grupos.map((g) => (
        <div key={g.ymd} className="space-y-1.5">
          <div className="sticky top-1.5 z-10 mx-auto w-fit rounded-full border bg-card px-3 py-0.5 text-xs text-muted-foreground shadow-sm lg:top-0 lg:border-0 lg:bg-muted lg:text-[10px] lg:uppercase lg:tracking-wider lg:shadow-none">
            {nombreDeDia(g.ymd)}
          </div>
          {g.mensajes.map((m, i) => (
            <Burbuja
              key={m.huella}
              mensaje={m}
              propio={m.remitenteId === miMemberId}
              seguido={g.mensajes[i - 1]?.remitenteId === m.remitenteId}
              enviando={enviando.has(m.huella)}
              onResponder={() => onResponder(m)}
              onAbrirImagen={onAbrirImagen}
            />
          ))}
        </div>
      ))}
    </div>
  );
});

function Burbuja({
  mensaje,
  propio,
  seguido,
  enviando,
  onResponder,
  onAbrirImagen,
}: {
  mensaje: MensajeRender;
  propio: boolean;
  /** El de antes es de la misma persona: no se repite su nombre. */
  seguido: boolean;
  enviando: boolean;
  onResponder: () => void;
  onAbrirImagen: (url: string) => void;
}) {
  return (
    <div
      className={cn("flex items-center", propio && "flex-row-reverse")}
      data-mensaje={mensaje.huella}
    >
      <div
        className={cn(
          "min-w-0 max-w-[82%] rounded-2xl px-3 py-2 lg:max-w-[78%]",
          propio
            ? "rounded-br-sm bg-primary text-primary-foreground"
            : "rounded-bl-sm bg-muted",
        )}
      >
        {!propio && !seguido && (
          <p className="text-xs font-semibold lg:text-[11px]">
            {mensaje.remitenteNombre}
          </p>
        )}
        {mensaje.replyHuella && (
          <button
            type="button"
            onClick={() => {
              if (mensaje.replyImagenUrl) onAbrirImagen(mensaje.replyImagenUrl);
            }}
            className="mb-1 block w-full rounded-md border-l-4 border-current/50 bg-black/10 px-2 py-1 text-left text-xs opacity-90 lg:text-[11px]"
          >
            <span className="block font-semibold">
              {mensaje.replyRemitenteNombre}
            </span>
            <span className="line-clamp-2">
              {mensaje.replyTexto ||
                (mensaje.replyImagenUrl ? "📷 Imagen" : "")}
            </span>
          </button>
        )}
        {mensaje.mediaUrl && (
          <button
            type="button"
            className="mb-1 block w-full overflow-hidden rounded-md"
            onClick={() => onAbrirImagen(mensaje.mediaUrl!)}
            aria-label="Ampliar imagen"
          >
            <img
              src={mensaje.mediaUrl}
              alt={mensaje.mediaFileName ?? "imagen"}
              className="max-h-64 min-h-24 w-full object-cover"
              decoding="async"
              loading="lazy"
            />
          </button>
        )}
        {mensaje.texto && (
          <p className="whitespace-pre-wrap break-words text-base leading-snug lg:text-sm lg:leading-normal">
            {mensaje.texto}
          </p>
        )}
        <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[11px] opacity-70 lg:text-[10px]">
          {enviando ? (
            <Clock className="h-3 w-3" aria-label="Enviando" />
          ) : (
            <span>{horaDe(mensaje.fechaISO)}</span>
          )}
          <button
            type="button"
            onClick={onResponder}
            className="hidden hover:opacity-100 lg:block"
            aria-label="Responder"
          >
            <CornerUpLeft className="h-3 w-3" />
          </button>
        </div>
      </div>
      {/* Afuera de la burbuja: adentro mide 12 px y no se le atina con el dedo. */}
      <button
        type="button"
        onClick={onResponder}
        className={cn(BOTON_ICONO, "h-10 w-10 text-muted-foreground/70 lg:hidden")}
        aria-label="Responder"
      >
        <CornerUpLeft className="h-4 w-4" />
      </button>
    </div>
  );
}
