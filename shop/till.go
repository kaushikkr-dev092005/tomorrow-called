package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"fmt"
	"math/big"
	"net"
	"net/http"
	"time"
)

// The card company set this machine up on 14 June 2026.
var installed = time.Date(2026, time.June, 14, 9, 0, 0, 0, time.UTC)

// Card is the card machine. The card company vouches for it with a certificate
// that lasts a year, and Renew asks for another.
type Card struct {
	company *x509.Certificate
	key     *ecdsa.PrivateKey
	current *tls.Certificate
	expires time.Time
}

// NewCard sets the machine up as it was on the day it was installed.
func NewCard() (*Card, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	company := &x509.Certificate{
		SerialNumber:          big.NewInt(1),
		Subject:               pkix.Name{CommonName: "The card company"},
		NotBefore:             installed.AddDate(-10, 0, 0),
		NotAfter:              installed.AddDate(200, 0, 0),
		KeyUsage:              x509.KeyUsageCertSign,
		IsCA:                  true,
		BasicConstraintsValid: true,
	}
	der, err := x509.CreateCertificate(rand.Reader, company, company, &key.PublicKey, key)
	if err != nil {
		return nil, err
	}
	if company, err = x509.ParseCertificate(der); err != nil {
		return nil, err
	}
	c := &Card{company: company, key: key}
	return c, c.Renew(installed)
}

// Renew gets a certificate that is good for a year from the given day.
func (c *Card) Renew(from time.Time) error {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	expires := from.AddDate(1, 0, 0)
	der, err := x509.CreateCertificate(rand.Reader, &x509.Certificate{
		SerialNumber: big.NewInt(from.Unix()),
		Subject:      pkix.Name{CommonName: "Card machine, Early Riser"},
		DNSNames:     []string{"localhost"},
		IPAddresses:  []net.IP{net.IPv4(127, 0, 0, 1)},
		NotBefore:    from,
		NotAfter:     expires,
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}, c.company, &key.PublicKey, c.key)
	if err != nil {
		return err
	}
	c.current, c.expires = &tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key}, expires
	return nil
}

// Company is what the shop trusts: the card company's own certificate.
func (c *Card) Company() []byte {
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: c.company.Raw})
}

// TLS answers each customer with the machine's current certificate.
func (c *Card) TLS() *tls.Config {
	return &tls.Config{GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) {
		return c.current, nil
	}}
}

// Till answers when the shop asks whether it can take cards.
func Till() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /ready", func(w http.ResponseWriter, _ *http.Request) { fmt.Fprintln(w, "ready") })
	return mux
}
