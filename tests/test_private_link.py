"""Offline fixtures for the post-deployment checker. No live DNS or Azure calls."""

import unittest
from unittest.mock import patch

from scripts.verify_private_link import targets, verify


class PrivateLinkTests(unittest.TestCase):
    def setUp(self):
        self.config = {
            "registry": {
                "cidr": "10.42.1.0/28",
                "login": "lab.azurecr.io",
                "data": ["lab.eastus2.data.azurecr.io"],
            },
            "vault": {"cidr": "10.42.1.16/28", "host": "kv-lab.vault.azure.net"},
        }

    @staticmethod
    def dns(*ips):
        return [(None, None, None, None, (ip, 443)) for ip in ips]

    @patch("scripts.verify_private_link.socket.create_connection")
    @patch("scripts.verify_private_link.socket.getaddrinfo")
    @patch("scripts.verify_private_link.ssl.create_default_context")
    def test_tls_uses_checked_addresses_and_original_hostnames(self, context, dns, dial):
        ips = ["10.42.1.4", "10.42.1.5", "10.42.1.20"]
        dns.side_effect = [self.dns(ip) for ip in ips]
        with patch("builtins.print"):
            verify(self.config)
        self.assertEqual([call.args[0] for call in dial.call_args_list], [(ip, 443) for ip in ips])
        calls = context.return_value.wrap_socket.call_args_list
        self.assertEqual([call.kwargs["server_hostname"] for call in calls],
                         ["lab.azurecr.io", "lab.eastus2.data.azurecr.io", "kv-lab.vault.azure.net"])

    @patch("scripts.verify_private_link.socket.create_connection")
    @patch("scripts.verify_private_link.socket.getaddrinfo")
    def test_unexpected_answers_stop_all_connections(self, dns, dial):
        for answers in [(), ("10.42.1.20", "203.0.113.2"), ("10.42.1.5",), ("::1",)]:
            with self.subTest(answers=answers):
                dns.side_effect = [self.dns("10.42.1.4"), self.dns("10.42.1.5"), self.dns(*answers)]
                with self.assertRaises(ValueError):
                    verify(self.config)
                dial.assert_not_called()

    def test_requires_data_endpoint(self):
        self.config["registry"]["data"] = []
        with self.assertRaises(ValueError):
            list(targets(self.config))

    def test_rejects_public_subnet(self):
        self.config["registry"]["cidr"] = "203.0.113.0/28"
        with self.assertRaises(ValueError):
            list(targets(self.config))


if __name__ == "__main__":
    unittest.main()
