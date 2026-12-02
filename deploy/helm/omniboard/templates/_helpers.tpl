{{- define "omniboard.nginxPort" -}}8080{{- end -}}

{{- define "omniboard.selectorLabels" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/part-of: omniboard
{{- end -}}

{{- define "omniboard.podLabels" -}}
{{ include "omniboard.selectorLabels" . }}
app.kubernetes.io/component: {{ .component }}
{{- end -}}

{{- define "omniboard.labels" -}}
{{ include "omniboard.podLabels" . }}
app.kubernetes.io/managed-by: {{ .root.Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .root.Chart.Name .root.Chart.Version | replace "+" "_" }}
{{- end -}}

{{- define "omniboard.commonLabels" -}}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/part-of: omniboard
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
{{- end -}}

{{- define "omniboard.image" -}}
{{- $reference := printf "%s:%s" .image.repository (.image.tag | default .root.Chart.AppVersion) -}}
{{- if .image.digest }}{{ printf "%s@%s" $reference .image.digest }}{{ else }}{{ $reference }}{{ end -}}
{{- end -}}

{{- define "omniboard.containerSecurityContext" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities:
  drop: [ALL]
{{- end -}}

{{- define "omniboard.podSecurityContext" -}}
runAsNonRoot: true
runAsUser: {{ . }}
runAsGroup: {{ . }}
seccompProfile:
  type: RuntimeDefault
{{- end -}}

{{- define "omniboard.imagePullSecrets" -}}
{{- with .Values.imagePullSecrets }}
imagePullSecrets:
  {{- range . }}
  - name: {{ . }}
  {{- end }}
{{- end }}
{{- end -}}

{{- define "omniboard.scheme" -}}
{{ ternary "https" "http" .Values.ingress.tls.enabled }}
{{- end -}}

{{- define "omniboard.apiOrigin" -}}
{{ include "omniboard.scheme" . }}://{{ .Values.ingress.hosts.api }}
{{- end -}}

{{- define "omniboard.clientOrigins" -}}
{{ include "omniboard.scheme" . }}://{{ .Values.ingress.hosts.workspace }},{{ include "omniboard.scheme" . }}://{{ .Values.ingress.hosts.admin }}
{{- end -}}

{{- define "omniboard.databaseSecret" -}}
{{ .Values.externalDatabase.existingSecret | default .Values.secrets.existingSecret }}
{{- end -}}

{{- define "omniboard.redisSecret" -}}
{{ .Values.externalRedis.existingSecret | default .Values.secrets.existingSecret }}
{{- end -}}

{{- define "omniboard.migrateHookEvents" -}}
{{ ternary "post-install,pre-upgrade" "pre-install,pre-upgrade" .Values.postgresql.enabled }}
{{- end -}}

{{- define "omniboard.migrateSupportAnnotations" -}}
{{- if not .Values.postgresql.enabled }}
annotations:
  "helm.sh/hook": {{ include "omniboard.migrateHookEvents" . }}
  "helm.sh/hook-weight": "-10"
  "helm.sh/hook-delete-policy": before-hook-creation
{{- end }}
{{- end -}}

{{- define "omniboard.datastorePeers" -}}
{{- range .cidrs }}
- ipBlock:
    cidr: {{ . }}
{{- end }}
{{- if .enabled }}
- podSelector:
    matchLabels:
      app.kubernetes.io/name: {{ .name }}
      app.kubernetes.io/instance: {{ .root.Release.Name }}
{{- end }}
{{- end -}}

{{- define "omniboard.dnsEgress" -}}
- to:
    - namespaceSelector:
        matchLabels:
          kubernetes.io/metadata.name: kube-system
      podSelector:
        matchLabels:
          k8s-app: kube-dns
  ports:
    - protocol: UDP
      port: 53
    - protocol: TCP
      port: 53
{{- end -}}
