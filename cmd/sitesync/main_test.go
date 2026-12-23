package main

import (
	"strings"
	"testing"
)

func TestMarkup(t *testing.T) {
	out, err := markup(`{{define "mapview"}}{{/* a note */}}<div data-map{{if .Ready}} data-src="{{.PayloadURL}}"{{end}}>{{if .Route.SignedIn}}yours{{end}}{{range $t := mapSecTiers}}<i class="sec-{{$t}}"></i>{{end}}{{template "logo-mark" "glyph"}}</div>{{end}}`)
	if err != nil {
		t.Fatal(err)
	}
	got := string(out)
	if !strings.HasPrefix(got, `<div data-map data-src="/api/intel/universe"><i class="sec-10">`) || strings.Contains(got, "yours") || strings.Count(got, "<i ") != 11 {
		t.Fatalf("rendered %s", got)
	}
}
