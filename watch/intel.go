package watch

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// The intel windows' data (package gui, intel.go): the site's intel
// API, read with this computer's signed credential, so Axon needs no
// site sign-in. The answers pass through to the windows' pages as
// the site wrote them; the pages read the fields they draw.

// IntelThreads is the workbench's thread rows.
func (c *Client) IntelThreads(ctx context.Context) (json.RawMessage, error) {
	var out json.RawMessage
	err := c.do(ctx, http.MethodGet, "/api/intel/v1/threads", nil, &out)
	return out, err
}

// IntelFeed is the activity log, newer than report after.
func (c *Client) IntelFeed(ctx context.Context, after int64) (json.RawMessage, error) {
	var out json.RawMessage
	err := c.do(ctx, http.MethodGet, fmt.Sprintf("/api/intel/v1/feed?after=%d", after), nil, &out)
	return out, err
}

// IntelReport is one report broken down, as the workbench shows it.
func (c *Client) IntelReport(ctx context.Context, id int64) (json.RawMessage, error) {
	var out json.RawMessage
	err := c.do(ctx, http.MethodGet, fmt.Sprintf("/api/intel/v1/reports/%d", id), nil, &out)
	return out, err
}

// Universe is the site's public map payload (/map/universe.json): every
// system with its improved-projection position, and the gates.
func (c *Client) Universe(ctx context.Context) ([]byte, error) {
	return c.public(ctx, "/map/universe.json", nil, 64<<20)
}

// Layers is the site's public live map layers (/map/layers.json):
// kills, jumps, sovereignty and the threat scores, by system.
func (c *Client) Layers(ctx context.Context) ([]byte, error) {
	return c.public(ctx, "/map/layers.json", nil, 32<<20)
}

// MapSystem is one system's latest kills, battles and gate camp, as the
// site's map card shows them (/map/system.json).
func (c *Client) MapSystem(ctx context.Context, system int64) ([]byte, error) {
	return c.public(ctx, "/map/system.json", url.Values{"system": {strconv.FormatInt(system, 10)}}, 4<<20)
}

// MapJump is what a jump route is planned from (/map/jump.json): where
// a cyno can be lit, and the ships that jump.
func (c *Client) MapJump(ctx context.Context) ([]byte, error) {
	return c.public(ctx, "/map/jump.json", nil, 32<<20)
}

// public reads one of the site's public map files. Anyone may, so it is
// fetched plainly, not signed.
func (c *Client) public(ctx context.Context, path string, q url.Values, limit int64) ([]byte, error) {
	u, err := url.JoinPath(strings.TrimRight(c.Server, "/"), path)
	if err != nil {
		return nil, err
	}
	if len(q) > 0 {
		u += "?" + q.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	if c.Agent != "" {
		req.Header.Set("User-Agent", c.Agent)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, errors.New("the site's map is not available (" + res.Status + ")")
	}
	return io.ReadAll(io.LimitReader(res.Body, limit))
}
