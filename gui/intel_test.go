package gui

import (
	"io/fs"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/natemsz/axon/watch"
)

func pageFile(t *testing.T, name string) string {
	t.Helper()
	b, err := fs.ReadFile(page, "page/"+name)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// The Map window draws with the site's own script, sheet and markup
// (site/, cmd/sitesync). A refresh that brings a color, a control or a
// request this side does not know shows here, not over the game.
func TestSiteMapHasWhatItNeeds(t *testing.T) {
	sheet, theme := pageFile(t, "site/map.css"), pageFile(t, "theme.css")
	defined := func(css string) map[string]bool {
		out := map[string]bool{}
		for _, m := range regexp.MustCompile(`(--[a-z0-9-]+)\s*:`).FindAllStringSubmatch(css, -1) {
			out[m[1]] = true
		}
		return out
	}
	own, shared := defined(sheet), defined(theme)
	for _, m := range regexp.MustCompile(`var\((--[a-z0-9-]+)\)`).FindAllStringSubmatch(sheet, -1) {
		if !own[m[1]] && !shared[m[1]] {
			t.Errorf("site/map.css uses %s, which theme.css does not define", m[1])
		}
	}

	markup, around := pageFile(t, "site/map.html"), pageFile(t, "intel/map.js")
	for _, q := range []string{`class="map-crumbs"`, `class="map-tools"`, `class="map-zoom"`, `data-map-layer="feed"`, `class="map-card-route"`, `data-src="/api/intel/universe"`, `data-layers="/api/intel/layers"`} {
		if !strings.Contains(markup, q) {
			t.Errorf("site/map.html has no %s, which intel/map.js looks for", q)
		}
	}
	if strings.Contains(markup, "style=") {
		t.Error("site/map.html carries an inline style, which Axon's pages do not allow")
	}

	// What the script asks for is answered from Axon's server, or is
	// the reader's own data on the site, which it does without.
	without := map[string]bool{"/map/mine.json": true, "/map/scans.json": true, "/map/intel.json": true, "/map/kills.json": true}
	for _, m := range regexp.MustCompile(`"(/map/[a-z]+\.json)`).FindAllStringSubmatch(pageFile(t, "site/map.js"), -1) {
		if !without[m[1]] && !strings.Contains(around, `"`+m[1]+`"`) {
			t.Errorf("site/map.js asks for %s, which intel/map.js does not answer", m[1])
		}
	}
	for _, name := range []string{"map-ready", "map-select", "map-focus", "map-marks", "map-ping", "map-viewed", "map-intel"} {
		if !strings.Contains(pageFile(t, "site/map.js"), `"evesynapse:`+name+`"`) {
			t.Errorf("site/map.js has no evesynapse:%s", name)
		}
	}
}

// The map card's kills and the jump data pass through from the site,
// fetched as anyone would.
func TestIntelMapFiles(t *testing.T) {
	var asked []string
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = append(asked, r.URL.String())
		if r.Header.Get("Authorization") != "" {
			t.Errorf("%s carried the credential", r.URL)
		}
		_, _ = w.Write([]byte(`{"from":"` + r.URL.Path + `"}`))
	}))
	defer site.Close()
	s := overlayServer(t, site, watch.Config{})
	ask := func(path string) (int, string) {
		r := httptest.NewRequest(http.MethodGet, "http://"+s.host+path, nil)
		r.Header.Set("X-Axon-Key", s.key)
		w := httptest.NewRecorder()
		s.routes().ServeHTTP(w, r)
		return w.Code, w.Body.String()
	}
	if code, body := ask("/api/intel/system?system=30000142"); code != http.StatusOK || !strings.Contains(body, "/map/system.json") {
		t.Fatalf("a system's kills: %d %s", code, body)
	}
	if code, _ := ask("/api/intel/system?system=nope"); code != http.StatusBadRequest {
		t.Fatalf("no system: %d", code)
	}
	for range 2 {
		if code, body := ask("/api/intel/jump"); code != http.StatusOK || !strings.Contains(body, "/map/jump.json") {
			t.Fatalf("jump data: %d %s", code, body)
		}
	}
	if want := "/map/system.json?system=30000142 /map/jump.json"; strings.Join(asked, " ") != want {
		t.Fatalf("asked the site for %q, want %q", asked, want)
	}
	if code, body := ask("/api/intel/site"); code != http.StatusOK || !strings.Contains(body, site.URL+"/map/") {
		t.Fatalf("the site's map: %d %s", code, body)
	}
}

func TestSitePath(t *testing.T) {
	for p, want := range map[string]bool{
		"/system/?system=30000142": true, "/intel/kill/1/": true,
		"": false, "system/": false, "//evil.example/": false, "https://evil.example/": false, `/\evil.example`: false, "javascript:alert(1)": false,
	} {
		if sitePath(p) != want {
			t.Errorf("sitePath(%q) = %v", p, !want)
		}
	}
}
