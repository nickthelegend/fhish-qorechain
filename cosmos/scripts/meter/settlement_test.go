// Compiled in the upstream wasmvm test package to use its in-memory chain host.
package cosmwasm

import (
	"encoding/json"
	"fmt"
	"os"
	"testing"

	"github.com/CosmWasm/wasmvm/v2/internal/api"
	"github.com/CosmWasm/wasmvm/v2/types"
	"github.com/stretchr/testify/require"
)

const limit = uint64(10_000_000_000_000)

var cost = types.UFraction{Numerator: 1, Denominator: 1}

type dispatcher struct {
	vm     *VM
	sum    Checksum
	stores map[string]*api.Lookup
	used   uint64
}

func domain(name string) types.Env {
	e := api.MockEnv()
	e.Contract.Address = name
	e.Block.ChainID = "fhish-native-1"
	return e
}

func (d *dispatcher) GasConsumed() uint64 { return d.used }

func (d *dispatcher) Query(req types.QueryRequest, gas uint64) ([]byte, error) {
	if req.Wasm == nil || req.Wasm.Smart == nil {
		return nil, fmt.Errorf("expected smart query")
	}
	q := req.Wasm.Smart
	kv := d.stores[q.ContractAddr]
	if kv == nil {
		return nil, fmt.Errorf("unknown contract")
	}
	m := api.NewMockGasMeter(gas)
	kv.SetGasMeter(m)
	r, used, err := d.vm.Query(d.sum, domain(q.ContractAddr), q.Msg, kv, *api.NewMockAPI(), d, m, gas, cost)
	d.used += used
	if err != nil {
		return nil, err
	}
	if r.Err != "" {
		return nil, fmt.Errorf("%s", r.Err)
	}
	return r.Ok, nil
}

func TestFhishMeter(t *testing.T) {
	var fixture map[string]json.RawMessage
	f, err := os.ReadFile(os.Getenv("FIXTURE"))
	require.NoError(t, err)
	require.NoError(t, json.Unmarshal(f, &fixture))
	vm := withVM(t)
	code := createTestContract(t, vm, os.Getenv("FHISH_WASM"))
	d := &dispatcher{vm: vm, sum: code, stores: map[string]*api.Lookup{}}
	info := api.MockInfo("alice", nil)
	for _, name := range []string{"settlement", "oracle", "token"} {
		meter := api.NewMockGasMeter(limit)
		kv := api.NewLookup(meter)
		d.stores[name] = kv
		r, _, err := vm.Instantiate(code, domain(name), info, fixture[name], kv, *api.NewMockAPI(), d, meter, limit, cost)
		require.NoError(t, err)
		require.Empty(t, r.Err)
	}
	exec := func(name string, inf types.MessageInfo, msg []byte) (*types.ContractResult, uint64) {
		meter := api.NewMockGasMeter(limit)
		kv := d.stores[name]
		kv.SetGasMeter(meter)
		r, used, err := vm.Execute(code, domain(name), inf, msg, kv, *api.NewMockAPI(), d, meter, limit, cost)
		require.NoError(t, err)
		return r, used
	}
	wrap := api.MockInfo("alice", []types.Coin{types.NewCoin(5_000_000, "uqor")})
	r, _ := exec("token", wrap, []byte(`{"wrap":{}}`))
	require.Empty(t, r.Err)
	var alter map[string]map[string]any
	require.NoError(t, json.Unmarshal(fixture["batch"], &alter))
	sig := alter["post_batch"]["signature"].(string)
	replacement := "A"
	if sig[:1] == "A" {
		replacement = "B"
	}
	alter["post_batch"]["signature"] = replacement + sig[1:]
	bad, err := json.Marshal(alter)
	require.NoError(t, err)
	r, usedInvalid := exec("settlement", info, bad)
	require.Contains(t, r.Err, "invalid ML-DSA-87 signature")
	r, used := exec("settlement", info, fixture["batch"])
	require.Empty(t, r.Err)
	t.Logf("Valid 3-result settlement internal Wasm gas %d; invalid signature internal Wasm gas %d", used, usedInvalid)
}
