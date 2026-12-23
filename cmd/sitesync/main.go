// Command sitesync refreshes Axon's copy of the site's map: the script
// and the sheet as they are, and the markup rendered for a page of its
// own. The Map window (gui/page/intel/map.html) draws with them, so the
// game's map and the site's are one map. From Axon's root, after the
// map changes on the site:
//
//	go run ./cmd/sitesync ../evesynapse
package main

import (
	"bytes"
	"fmt"
	"html/template"
	"log"
	"os"
	"path/filepath"
)

const dest = "gui/page/site"

func main() {
	log.SetFlags(0)
	if len(os.Args) != 2 {
		log.Fatal("usage: go run ./cmd/sitesync <an EveSynapse checkout>")
	}
	if err := refresh(os.Args[1], dest); err != nil {
		log.Fatal(err)
	}
	fmt.Println("the map in " + dest + " is the site's; run go test ./gui, then look at the Map window")
}

// refresh copies the map from the site's checkout into dir.
func refresh(site, dir string) error {
	app := filepath.Join(site, "internal", "app")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	for _, name := range []string{"map.js", "map.css"} {
		b, err := os.ReadFile(filepath.Join(app, "static", name))
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(dir, name), b, 0o644); err != nil {
			return err
		}
	}
	raw, err := os.ReadFile(filepath.Join(app, "templates", "mapview.html"))
	if err != nil {
		return err
	}
	b, err := markup(string(raw))
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, "map.html"), b, 0o644)
}

// markup renders the site's map template for a reader who is not
// signed in, its data coming from Axon's own server. The brand mark is
// left out: only the site's screenshots draw it.
func markup(mapview string) ([]byte, error) {
	t, err := template.New("site").Funcs(template.FuncMap{
		"mapSecTiers": func() []int { return []int{10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0} },
	}).Parse(mapview + `{{define "logo-mark"}}{{end}}{{define "wordmark-svg"}}{{end}}`)
	if err != nil {
		return nil, err
	}
	type route struct {
		SignedIn, Waypoints bool
		Here                int64
	}
	var out bytes.Buffer
	err = t.ExecuteTemplate(&out, "mapview", struct {
		Ready                 bool
		PayloadURL, LayersURL string
		Route                 route
	}{Ready: true, PayloadURL: "/api/intel/universe", LayersURL: "/api/intel/layers"})
	return out.Bytes(), err
}
