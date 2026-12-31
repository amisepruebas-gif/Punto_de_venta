import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Bell,
  BellOff,
  MessageCircle,
  Plus,
  Smartphone,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { horaDe, nombreDeDia } from "@/lib/dias";
import { useCapa } from "@/hooks/useCapa";
import { sinLeer } from "@/features/chat/sinLeer";
import { useChatList, type ChatListItem } from "@/features/chat/useChatList";
import { ChatView } from "@/features/chat/ChatView";
import { NuevoChatDirectoModal } from "@/features/chat/NuevoChatDirectoModal";
import {
  leerPermisoNotificacion,
  pedirPermisoNotificacion,
  type EstadoPermisoNotificacion,
} from "@/features/chat/useChatNotifications";
import { useNodos } from "@/features/nodos/useNodos";
import { useAdminWhitelist } from "@/features/equipo-chat/useAdminWhitelist";
import { useColaboradores } from "@/features/equipo-chat/useColaboradores";
import { ymdPaddedMX, type ChatTipo } from "@shared";

type ChatSeleccionado = {
  chatId: string;
  tipo: ChatTipo;
};

/**
 * Página principal de chats del admin: lista de grupos (uno por nodo) + chats
 * directos, y la conversación elegida.
 *
 * En computadora van lado a lado. En pantallas más chicas no caben: se ve una
 * cosa a la vez, y en el teléfono la conversación ocupa toda la pantalla. El chat
 * elegido va en la dirección (`?grupo=` o `?directo=`) para que el «atrás» del
 * teléfono regrese a la lista en vez de salir de la página.
 */
export function ChatPage() {
  const { grupos, directos, loading, uid } = useChatList();
  const { nodos, loading: nodosLoading } = useNodos();
  const { items: whitelist } = useAdminWhitelist();
  const { items: colaboradores } = useColaboradores();

  const [params] = useSearchParams();
  const navigate = useNavigate();
  const desdeLista = (useLocation().state as { desdeLista?: boolean } | null)?.desdeLista;
  const grupo = params.get("grupo");
  const directo = params.get("directo");
  const seleccionado: ChatSeleccionado | null = grupo
    ? { chatId: grupo, tipo: "grupo" }
    : directo
      ? { chatId: directo, tipo: "directo" }
      : null;
  const capaNuevo = useCapa("nuevo-chat");
  const [permisoNotif, setPermisoNotif] = useState<EstadoPermisoNotificacion>(
    leerPermisoNotificacion(),
  );

  useEffect(() => {
    // Re-leer el permiso si el user lo cambia desde la barra del navegador
    // (no hay evento estándar; revalidamos al recobrar foco en la ventana).
    function actualizar() {
      setPermisoNotif(leerPermisoNotificacion());
    }
    window.addEventListener("focus", actualizar);
    return () => window.removeEventListener("focus", actualizar);
  }, []);

  async function onPedirPermiso() {
    const r = await pedirPermisoNotificacion();
    setPermisoNotif(r);
  }

  // Mapeos rápidos para resolver nombres a partir de IDs.
  const nodosById = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of nodos) m.set(n.nodoId, n.nombre);
    return m;
  }, [nodos]);

  const adminsByUid = useMemo(() => {
    const m = new Map<string, string>();
    for (const w of whitelist) {
      if (w.uid) m.set(w.uid, w.email);
    }
    return m;
  }, [whitelist]);

  const colaboradoresById = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of colaboradores) m.set(c.colaboradorId, c.nombre || c.username);
    return m;
  }, [colaboradores]);

  function tituloPara(chat: ChatListItem): { titulo: string; subtitulo: string } {
    if (chat.tipo === "grupo" && chat.nodoId) {
      const nombre =
        nodosById.get(chat.nodoId) ?? (nodosLoading ? "…" : chat.nodoId.slice(0, 12));
      const habilitados = chat.colaboradoresHabilitados?.length ?? 0;
      const sub = `Grupo del nodo${
        habilitados > 0 ? ` · ${habilitados} colaborador${habilitados === 1 ? "" : "es"}` : ""
      }`;
      return { titulo: nombre, subtitulo: sub };
    }
    // Directo: el otro miembro = el que NO soy yo.
    const otro = chat.miembros?.find((m) => m !== uid) ?? "";
    const otroNombre =
      adminsByUid.get(otro) ?? colaboradoresById.get(otro) ?? otro.slice(0, 12);
    return { titulo: otroNombre, subtitulo: "Chat directo" };
  }

  /** De la lista a un chat es un paso (para poder regresar); de un chat a otro
   *  (solo en computadora) o desde «Nuevo», no se amontonan. */
  function abrirChat({ chatId, tipo }: ChatSeleccionado, reemplazar = !!seleccionado) {
    navigate(
      { search: new URLSearchParams({ [tipo]: chatId }).toString() },
      { replace: reemplazar, state: { desdeLista: desdeLista || !seleccionado } },
    );
  }

  function volverALista() {
    if (desdeLista) navigate(-1);
    else navigate("/chat", { replace: true });
  }

  const datos = seleccionado
    ? [...grupos, ...directos].find(
        (c) => c.docId === seleccionado.chatId && c.tipo === seleccionado.tipo,
      )
    : null;
  const titulo = datos ? tituloPara(datos) : null;

  return (
    <div className="flex h-full">
      {/* Lista */}
      <aside
        className={cn(
          "w-full flex-col bg-card lg:flex lg:w-80 lg:shrink-0 lg:border-r",
          seleccionado ? "hidden" : "flex",
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b px-4 py-2 lg:items-start lg:py-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight lg:text-lg">Chats</h1>
            <p className="hidden text-xs text-muted-foreground lg:block">
              Grupos por nodo + directos
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={capaNuevo.abrir}
              aria-label="Nuevo chat directo"
              className="h-11 px-4 lg:h-9 lg:px-3"
            >
              <Plus className="mr-1 h-4 w-4 lg:h-3.5 lg:w-3.5" />
              Nuevo
            </Button>
            {/* Los avisos del navegador solo funcionan en computadora: el Chrome
                del teléfono no deja mostrarlos desde la página. */}
            {permisoNotif === "default" && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={onPedirPermiso}
                className="hidden h-7 px-2 text-[11px] lg:inline-flex"
                title="Permitir notificaciones del navegador"
              >
                <Bell className="mr-1 h-3 w-3" />
                Activar notif.
              </Button>
            )}
            {permisoNotif === "denied" && (
              <span
                className="hidden items-center gap-1 text-[10px] text-muted-foreground lg:inline-flex"
                title="El navegador bloqueó las notificaciones. Cámbialo desde la barra de URL → permisos → Notificaciones."
              >
                <BellOff className="h-3 w-3" />
                Notif. bloqueadas
              </span>
            )}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          {loading ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Cargando…
            </p>
          ) : (
            <>
              <Seccion
                titulo="Grupos por nodo"
                icon={<Smartphone className="h-3.5 w-3.5" />}
                items={grupos}
                seleccionado={seleccionado}
                uid={uid}
                onClick={(c) => abrirChat({ chatId: c.docId, tipo: c.tipo })}
                tituloPara={tituloPara}
              />
              <Seccion
                titulo="Directos"
                icon={<User className="h-3.5 w-3.5" />}
                items={directos}
                seleccionado={seleccionado}
                uid={uid}
                onClick={(c) => abrirChat({ chatId: c.docId, tipo: c.tipo })}
                tituloPara={tituloPara}
              />
            </>
          )}
        </div>
      </aside>

      {/* Conversación. En el teléfono, encima de todo (también del encabezado del
          panel, pero abajo de su menú, que es z-40). */}
      <section
        className={cn(
          "min-w-0 flex-1 bg-card max-md:fixed max-md:inset-0 max-md:z-30 lg:block",
          !seleccionado && "hidden",
        )}
      >
        {seleccionado && (titulo || loading) ? (
          <ChatView
            key={`${seleccionado.tipo}__${seleccionado.chatId}`}
            chatId={seleccionado.chatId}
            tipo={seleccionado.tipo}
            titulo={titulo?.titulo ?? "…"}
            subtitulo={titulo?.subtitulo}
            onVolver={volverALista}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
            <MessageCircle className="h-12 w-12 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              {seleccionado
                ? "Este chat ya no existe."
                : "Elige un chat de la lista para empezar."}
            </p>
            {seleccionado && (
              <Button variant="outline" onClick={volverALista}>
                Volver a los chats
              </Button>
            )}
          </div>
        )}
      </section>

      <NuevoChatDirectoModal
        open={capaNuevo.abierta}
        onClose={capaNuevo.cerrar}
        // El chat toma el lugar de la ventana: «atrás» regresa a la lista.
        onCreado={(pairId) => abrirChat({ chatId: pairId, tipo: "directo" }, true)}
      />
    </div>
  );
}

/** «N1» de «Nodo 1 Plaza», «M» de «Mayoreo». */
function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
    .join("")
    .toUpperCase();
}

function Seccion({
  titulo,
  icon,
  items,
  seleccionado,
  uid,
  onClick,
  tituloPara,
}: {
  titulo: string;
  icon: React.ReactNode;
  items: ChatListItem[];
  seleccionado: ChatSeleccionado | null;
  uid: string | null;
  onClick: (item: ChatListItem) => void;
  tituloPara: (c: ChatListItem) => { titulo: string; subtitulo: string };
}) {
  return (
    <div className="border-b last:border-b-0">
      <div className="flex items-center gap-2 px-4 pb-1 pt-3 text-xs font-semibold text-muted-foreground lg:py-2 lg:text-[11px] lg:uppercase lg:tracking-wider">
        {icon}
        {titulo}
        <span className="ml-auto rounded-full bg-muted px-1.5 text-[11px] lg:text-[10px]">
          {items.length}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="px-4 pb-2 text-xs text-muted-foreground/70">Vacío</p>
      ) : (
        <ul>
          {items.map((it) => {
            const { titulo, subtitulo } = tituloPara(it);
            const seleccionadoActivo =
              seleccionado?.chatId === it.docId &&
              seleccionado.tipo === it.tipo;
            const um = it.ultimoMensaje;
            const preview = um?.esMedia ? "📷 Imagen" : (um?.textoPreview ?? "Sin mensajes");
            // Sin repetir el nombre que ya va de título.
            const quien =
              um?.remitenteId === uid ? "Tú" : um?.remitenteNombre === titulo ? "" : um?.remitenteNombre;
            const nuevo = sinLeer(it, uid);
            return (
              <li key={`${it.tipo}__${it.docId}`}>
                <button
                  type="button"
                  onClick={() => onClick(it)}
                  data-abrir-chat={it.docId}
                  className={cn(
                    "flex w-full select-none items-center gap-3 px-4 py-2.5 text-left transition-colors [-webkit-tap-highlight-color:transparent] active:bg-accent lg:border-l-2 lg:py-2 [@media(hover:hover)]:hover:bg-accent",
                    seleccionadoActivo
                      ? "lg:border-l-primary lg:bg-accent"
                      : "lg:border-l-transparent",
                  )}
                >
                  <span
                    aria-hidden
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold text-muted-foreground lg:hidden"
                  >
                    {iniciales(titulo)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline justify-between gap-2">
                      <span
                        className={cn(
                          "min-w-0 truncate text-base lg:text-sm",
                          nuevo ? "font-bold" : "font-medium",
                        )}
                      >
                        {titulo}
                      </span>
                      {um?.fechaISO && (
                        <span className="shrink-0 text-xs text-muted-foreground lg:text-[10px]">
                          {cuandoFue(um.fechaISO)}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-2">
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate text-sm lg:text-xs",
                          nuevo ? "font-medium text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {quien && `${quien}: `}
                        {preview}
                      </span>
                      {nuevo && (
                        <span
                          role="img"
                          aria-label="Sin leer"
                          className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-600"
                        />
                      )}
                    </span>
                    <span className="hidden text-[10px] text-muted-foreground/70 lg:block">
                      {subtitulo}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Hoy la hora, ayer «Ayer», y antes la fecha corta: «28 dic». */
function cuandoFue(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const dia = nombreDeDia(ymdPaddedMX(new Date(ms)));
  if (dia === "Hoy") return horaDe(iso);
  if (dia === "Ayer") return dia;
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Mexico_City",
    day: "numeric",
    month: "short",
  }).format(ms);
}
