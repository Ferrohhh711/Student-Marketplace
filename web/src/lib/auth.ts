import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import { reconnectSocket } from './socket'
import type { Me } from './types'

// Who is signed in? `null` means nobody.
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => (await api<{ user: Me | null }>('/auth/session')).user,
    staleTime: 60_000,
  })
}

// Call after anything that signs someone in or out: refresh everything that
// depends on who is looking, and reconnect the live socket as the new user.
export function useSessionChanged() {
  const qc = useQueryClient()
  return async () => {
    reconnectSocket()
    await qc.resetQueries()
  }
}

export function useLogout() {
  const changed = useSessionChanged()
  return useMutation({
    mutationFn: (everywhere: boolean = false) => api(everywhere ? '/auth/logout-all' : '/auth/logout', { method: 'POST' }),
    onSuccess: changed,
  })
}

export function useFavorites() {
  const { data: me } = useMe()
  const qc = useQueryClient()
  const ids = new Set(me?.favorites ?? [])
  const toggle = useMutation({
    mutationFn: (id: string) => api(`/favorites/${id}`, { method: ids.has(id) ? 'DELETE' : 'PUT' }),
    onMutate: id => {
      // Optimistic update: flip the heart instantly, the server catches up.
      qc.setQueryData<Me | null>(['me'], old => old && {
        ...old,
        favorites: ids.has(id) ? (old.favorites ?? []).filter(f => f !== id) : [...(old.favorites ?? []), id],
      })
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['me'] })
      qc.invalidateQueries({ queryKey: ['favorites'] })
    },
  })
  return { isSaved: (id: string) => ids.has(id), toggle: toggle.mutate, signedIn: Boolean(me) }
}
